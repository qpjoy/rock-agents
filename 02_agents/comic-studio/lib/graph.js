// 整条漫剧流水线的图。studio.js 和后面几课都从这里拿图。
//
// 为什么是「工厂函数」而不是模块级的一张图：
// AssetStore、BudgetGuard、JobBoard 都是**运行时对象**，不能放进 State（State 要能序列化，
// 才能被 Checkpointer 存下来）。用闭包把它们捆进节点，图本身仍然只依赖可序列化的 State。
import { StateGraph, Send, Command, interrupt, START, END } from "@langchain/langgraph";
import { ComicState, latestFrame, digestsOf } from "./state.js";
import { Premise, Shot } from "./contracts.js";
import { digestOf } from "./assets.js";
import { draftStoryboard, reviewFrame } from "./model.js";
import { renderFrame, submitClip, pollClip, frameStats, FRAME_SIZE } from "./imaging.js";
import { hardRules, judge, reworkShot } from "./quality.js";
import { buildSrt, concatClips, hasFFmpeg } from "./video.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const emit = (config, event) => config?.writer?.(event);

/**
 * @param {object} deps
 * @param {import("./assets.js").AssetStore} deps.store
 * @param {import("./quality.js").BudgetGuard} deps.budget
 * @param {import("./mockstudio.js").JobBoard} deps.jobBoard
 * @param {Set<string>} [deps.defects] 教学开关：这些分镜的第一次出图故意是废帧
 * @param {function} [deps.approver] 不传就真的 interrupt 暂停；传了就用它当「审核人」
 */
export function createComicGraph({ store, budget, jobBoard, defects = new Set(), approver = null, checkpointer = null }) {
  // ── 出图子图：一个分镜从「画」到「判」的完整生命周期 ──────────────
  const renderGraph = new StateGraph(ComicState)
    // 这一轮要画哪些镜：第一轮画全部，之后只画 pending（帧级增量返工）
    .addNode("plan", (state, config) => {
      const todo = state.pending.length ? state.pending : state.storyboard.shots;
      emit(config, { type: "round", shots: todo.map((s) => s.id), reason: state.pending.length ? "返工" : "首轮" });
      return { log: [`出图这一轮要做 ${todo.length} 镜：${todo.map((s) => s.id).join(" ")}`] };
    })

    // 一个分镜一次调用。Send 的载荷就是这个节点看到的全部输入，所以要把它需要的东西都塞进去。
    .addNode("render", async (input, config) => {
      const { shot, storyboard, take } = input;
      budget.spend();
      emit(config, { type: "render", shotId: shot.id, take });

      const bytes = await renderFrame({
        shot, storyboard,
        seed: (shot.index * 1000 + take * 7919) >>> 0,
        defect: take === 1 && defects.has(shot.id) ? "blank" : null,
      });

      const stats = frameStats(bytes);
      const failures = hardRules({ bytes, shot, target: FRAME_SIZE, stats });
      // 硬规则没过就别去花钱做语义评审
      const semantic = failures.length
        ? { score: 0, reason: failures[0], fixHint: "先解决硬规则问题" }
        : await reviewFrame({ shot, stats, storyboard });

      const put = store.put({ kind: "frame", shotId: shot.id, bytes });
      if (!put.ok) {
        // 连入库体检都没过：这不是「画得不好」，是「文件是坏的」
        return {
          log: [`${shot.id} take${take} 入库被拒：${put.failures.join("；")}`],
          reports: [{
            shotId: shot.id, take, sha256: "0".repeat(64),
            hardFailures: put.failures, semanticScore: 0, semanticReason: put.failures[0],
            verdict: budget.refuse({ take }) ? "giveup" : "rework", giveupReason: budget.refuse({ take }) ?? "",
          }],
        };
      }

      const report = judge({
        shot, take, sha256: put.asset.sha256,
        hardFailures: failures, semantic, budget,
        previousDigests: digestsOf(input.knownAssets ?? [], shot.id),
      });
      emit(config, { type: "judged", shotId: shot.id, take, verdict: report.verdict, score: report.semanticScore });
      return {
        assets: [put.asset],
        reports: [report],
        log: [`${shot.id} take${take} → ${report.verdict}（${report.semanticScore} 分）${report.giveupReason}`],
      };
    })

    // 汇总：谁要返工、谁放弃、还能不能继续
    .addNode("triage", (state, config) => {
      const byShot = new Map();
      for (const r of state.reports) {
        const prev = byShot.get(r.shotId);
        if (!prev || r.take > prev.take) byShot.set(r.shotId, r);
      }
      const rework = state.storyboard.shots
        .filter((s) => byShot.get(s.id)?.verdict === "rework")
        .map((s) => Shot.parse(reworkShot(s, { take: byShot.get(s.id).take, fixHint: byShot.get(s.id).semanticReason })));
      emit(config, { type: "triage", rework: rework.map((s) => s.id), budget: budget.snapshot() });
      return { pending: rework, log: rework.length ? [`需要返工：${rework.map((s) => s.id).join(" ")}`] : ["这一轮全部通过"] };
    })

    .addEdge(START, "plan")
    .addConditionalEdges("plan", (state) => {
      const todo = state.pending.length ? state.pending : state.storyboard.shots;
      return todo.map((shot) => {
        const take = state.assets.filter((a) => a.kind === "frame" && a.shotId === shot.id).length + 1;
        // 把 worker 需要的一切都放进载荷：它看不见父图的 State
        return new Send("render", { shot, storyboard: state.storyboard, take, knownAssets: state.assets });
      });
    }, ["render"])
    .addEdge("render", "triage")
    // 这里是整个项目唯一的环。能跳出去，靠的是 triage 里 budget 已经把 rework 变成了 giveup。
    .addConditionalEdges("triage", (state) => (state.pending.length ? "plan" : END), ["plan", END])
    .compile();

  // ── 父图 ──────────────────────────────────────────────────────────
  const builder = new StateGraph(ComicState)
    .addNode("script", async (state, config) => {
      emit(config, { type: "phase", name: "分镜" });
      const storyboard = await draftStoryboard(Premise.parse(state.premise));
      return { storyboard, log: [`分镜完成：${storyboard.shots.length} 镜，${storyboard.characters.length} 个角色`] };
    })

    // 固定并行：这两件事互不依赖，没有理由排队做
    .addNode("cast", (state) => ({
      log: [`角色锚点：${state.storyboard.characters.map((c) => `${c.name}(${c.palette[0]})`).join("、")}`],
    }))
    .addNode("scene", (state) => ({
      log: [`全片基调：${state.storyboard.shots.map((s) => s.size).join("→")}`],
    }))
    .addNode("prep", () => ({ log: ["准备完成，进入出图"] }))

    .addNode("produce", renderGraph)

    // 人工审核：人批准的是**这一组确切的字节**，不是「这个分镜」这个抽象概念
    .addNode("gate", async (state, config) => {
      const frames = state.storyboard.shots.map((s) => latestFrame(state.assets, s.id)).filter(Boolean);
      const { digest, items } = digestOf(frames.map((f) => ({ key: `${f.shotId}#${f.take}`, sha256: f.sha256 })));
      const payload = {
        question: `${frames.length} 镜已出图，是否放行进入出片？`,
        digest, items,
        giveups: state.reports.filter((r) => r.verdict === "giveup").map((r) => `${r.shotId}: ${r.giveupReason}`),
      };
      emit(config, { type: "gate", digest: digest.slice(0, 12), frames: frames.length });

      // approver 是给自动化测试和课程用的；不传就真的停在这里等人
      const reply = approver ? await approver(payload) : interrupt(payload);

      // 令牌校验：人看过之后资产又变了，这张票就作废
      if (reply.digest && reply.digest !== digest) {
        return new Command({
          goto: "stale",
          update: { review: "stale", log: [`审核令牌作废：签的是 ${reply.digest.slice(0, 12)}，现在是 ${digest.slice(0, 12)}`] },
        });
      }
      const token = {
        scope: "frames", digest, items,
        issuedAt: new Date().toISOString(),
        decision: reply.decision, note: reply.note ?? "",
      };
      if (reply.decision === "reject") {
        return new Command({ goto: "stale", update: { token, review: "reject", log: ["审核否决，全片终止"] } });
      }
      if (reply.decision === "rework") {
        const picked = state.storyboard.shots.filter((s) => (reply.shots ?? []).includes(s.id));
        return new Command({
          goto: "produce",
          update: {
            token, review: "rework",
            pending: picked.map((s) => Shot.parse(reworkShot(s, { take: 1, fixHint: reply.note ?? "" }))),
            log: [`审核要求返工：${picked.map((s) => s.id).join(" ")}`],
          },
        });
      }
      return new Command({ goto: "clips", update: { token, review: "approve", log: ["审核通过，进入出片"] } });
    }, { ends: ["produce", "clips", "stale"] })

    .addNode("stale", (state) => ({ stop: state.review === "reject" ? "rejected" : "stale" }))

    // 异步出片：提交只拿 id，等待交给下一个节点
    .addNode("clips", async (state, config) => {
      const jobs = [];
      for (const shot of state.storyboard.shots) {
        const frame = latestFrame(state.assets, shot.id);
        if (!frame) continue;
        const handle = await submitClip({ shot, frame, jobBoard });
        jobs.push({ shotId: shot.id, backend: handle.backend, id: handle.id });
        emit(config, { type: "submitted", shotId: shot.id, jobId: handle.id });
      }
      return { jobs, log: [`已提交 ${jobs.length} 个出片任务`] };
    })

    // 轮询 → 落盘。进程中途挂掉也没关系：任务 id 在 State 里，State 在 Checkpointer 里。
    .addNode("await_clips", async (state, config) => {
      const assets = [];
      for (const job of state.jobs) {
        if (state.assets.some((a) => a.kind === "clip" && a.shotId === job.shotId)) continue;
        const shot = state.storyboard.shots.find((s) => s.id === job.shotId);
        for (let tick = 0; ; tick++) {
          const r = await pollClip({ handle: job, jobBoard, shot });
          emit(config, { type: "poll", shotId: job.shotId, status: r.status, progress: r.progress });
          if (r.status === "succeeded") {
            const put = store.put({ kind: "clip", shotId: job.shotId, bytes: r.bytes });
            if (!put.ok) return { stop: "clip_rejected", log: [`${job.shotId} 片段入库被拒：${put.failures.join("；")}`] };
            assets.push(put.asset);
            break;
          }
          if (r.status === "failed" || tick > 120) return { stop: "clip_failed", log: [`${job.shotId} 出片失败`] };
          await sleep(250);
        }
      }
      return { assets, log: [`${assets.length} 个片段已落盘`] };
    })

    .addNode("compose", async (state, config) => {
      if (!hasFFmpeg()) return { stop: "no_ffmpeg", log: ["没有找到 ffmpeg，前面的产物都在，只是拼不成片"] };
      const clips = state.storyboard.shots
        .map((s) => state.assets.filter((a) => a.kind === "clip" && a.shotId === s.id).at(-1))
        .filter(Boolean);
      emit(config, { type: "compose", clips: clips.length });
      const film = await concatClips(clips.map((c) => c.path));
      const put = store.put({ kind: "film", shotId: "FILM", bytes: film });
      if (!put.ok) return { stop: "film_rejected", log: [`成片入库被拒：${put.failures.join("；")}`] };
      const srt = store.put({ kind: "subtitle", shotId: "FILM", bytes: buildSrt(state.storyboard.shots), expect: "srt" });
      return {
        assets: srt.ok ? [put.asset, srt.asset] : [put.asset],
        film: put.asset.path,
        stop: "done",
        log: [`成片：${put.asset.path}`],
      };
    })

    .addEdge(START, "script")
    .addEdge("script", "cast")
    .addEdge("script", "scene")   // cast / scene 固定并行
    .addEdge("cast", "prep")
    .addEdge("scene", "prep")     // prep 等两条都到齐
    .addEdge("prep", "produce")
    .addEdge("produce", "gate")
    .addEdge("clips", "await_clips")
    .addEdge("await_clips", "compose")
    .addEdge("compose", END)
    .addEdge("stale", END);

  return builder.compile(checkpointer ? { checkpointer } : {});
}
