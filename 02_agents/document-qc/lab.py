"""从客户需求到交接的 20 个可复现实验。运行 python lab.py --help 查看入口。"""
import argparse
import inspect
import json
import platform
import sys
from pathlib import Path
from importlib.metadata import version

import quality as q
from model import local_advice


def scope(folder):
    files = [f.name for f in sorted(folder.iterdir()) if f.is_file()]
    return {"两份输入": files, "检查范围": list(q.CHECKS),
            "验收单位": "每组材料 × 每条检查项", "交付给": "报告复核员，人工签发",
            "本期不自动判定": ["抄袭", "复测是否真实有效", "材料是否合规"]}


def readiness(folder):
    samples = [folder] + [q.ROOT / "samples" / k for k in q.CASES]
    checked = {p.name: all((p / name).is_file() for name in ("report.pdf", "assets.docx"))
               for p in samples}
    return {"输入齐备": checked, "规则数量": len(q.RULES),
            "可以试跑": all(checked.values()) and bool(q.RULES),
            "交付顺序": ["确认样本和口径", "打通一份报告", "反例测试", "断网复验", "培训签收"]}


def duplication(comment):
    prior = "巡检台账注明每周五由双人复核备份清单"
    boilerplate = "本次评估依据双方约定范围开展，结论仅适用于报告列明的时间及对象。"
    return {"待查原句": comment, "授权对照片段": prior,
            "含模板相似度": q.cosine(boilerplate+comment, boilerplate+prior),
            "去模板相似度": q.cosine(comment, prior),
            "复核原因": "检查每周三与每周五的差异。相似度只用于找到比对对象。"}


def citation_trial(fields):
    hits = q.retrieve("高危整改复测凭证", "青禾", 2)[:1]
    evidence = {**fields["复测凭证"], "rule": "QH-2.1"}
    return {"材料": evidence, "引用吻合": q.check_citation(evidence, fields, hits),
            "改成第 99 页": q.check_citation({**evidence, "page": 99}, fields, hits),
            "换成旧版规则": q.check_citation({**evidence, "rule": "QH-1"}, fields, hits)}


def diagnostics(folder, policy):
    try:
        q.pdf_fields(folder / "不存在的样本.pdf")
        failure = "未能触发预期错误"
    except FileNotFoundError:
        failure = "FileNotFoundError，先核对挂载目录与文件名"
    return {"故障注入": failure, "改回正确文件": q.agent(folder, policy)["状态"],
            "工具预算限制为 1 步": q.agent(folder, policy, budget=1)}


def handover(result, evaluation):
    blockers = result["告警"] + result["未完成"] + evaluation["差异"]
    return {"动作": "暂缓签收，交复核员排查" if blockers else "提交人工签收",
            "待处理": blockers, "培训操作": ["定位到证据", "核实后纠正源文件", "重跑原稿与历史反例"],
            "支持登记": [result["报告"], result["策略"], "保留版本和问题编号，不复制客户原文"]}


def report(case, result, evaluation):
    handoff = handover(result, evaluation)
    lines = ["# 青禾文档质检 · 教学交付单", "",
             f"报告 {result['报告']}　样本 {case}　策略 {result['策略']}",
             "", "## 单份报告", "", "检查状态　"+result["状态"],
             "工具轨迹　"+" → ".join(result["轨迹"])]
    lines += ["- "+s for s in result["告警"]+result["证据"]+result["未完成"]]
    lines += ["", "## 四份内置样本回归", "", "教学门槛　"+evaluation["教学门槛"]]
    lines += [f"- {k}　{v}" for k, v in evaluation["统计"].items()]
    lines += ["- "+s for s in evaluation["差异"]]
    lines += ["", "## 交接", "", handoff["动作"], "复核人及日期　________",
              "", "只覆盖四项教学检查。凭证有效性、业务结论与正式签发需由授权人员确认。"]
    return "\n".join(lines)+"\n"


def run_step(n, case, policy, folder):
    """每步都从选定文件重算所需数据，可以直接跳到任意一步。"""
    def out(title, details, *functions):
        source = "\n".join(inspect.getsource(f) for f in functions)
        return {"title": title, "data": details, "code": source}

    if n == 1:
        return out("先约定谁来签字", scope(folder), scope)
    if n == 2:
        return out("检查输入是否齐备", readiness(folder), readiness)
    if n == 3:
        fields = q.pdf_fields(folder / "report.pdf")
        return out(f"两页共取到 {len(fields)} 个字段", fields, q.pdf_fields)
    if n == 4:
        rows = q.word_rows(folder / "assets.docx")
        return out(f"读取 {len(rows)} 行资产明细", rows, q.word_rows)
    fields, rows, data, totals = q.inspect_file(folder)
    if n == 5:
        return out(f"{data['template']} · 被测对象为{data['subject']}", data, q.normalize)
    if n == 6:
        return out("同号冲突，暂停求和" if totals["冲突行"] else f"实际合计 {totals['合计']}，报告写 {data['total']}",
                   totals, q.assets)
    issues = q.classify(data, totals, policy)
    if n == 7:
        return out(f"四个检查项，命中 {len(issues)} 项",
                   {label: "请复核" if label in issues else
                    "未计算" if label == "合计不符" and totals["冲突行"] else "未触发"
                    for label in q.CHECKS}, q.classify)
    if n == 8:
        return out("触发冲突提示" if q.contradiction(data, policy) else "未触发冲突提示",
                   {"策略": policy, "第 1 页": fields["本次发现高危"]["quote"],
                    "第 2 页": f"{data['batch']}发现 {data['found']} 项，已整改 {data['closed']} 项",
                    "范围一致": data["subject"] == data["scope"]}, q.contradiction)
    if n == 9:
        return out("比较原句和模板的影响", duplication(data["comment"]), duplication, q.cosine)
    if n == 10:
        return out("需补复测凭证" if q.proof_gap(data) else "编号格式符合，真实性待核",
                   {"问题编号": data["risk"], "登记已整改": data["closed"], "原始证据": fields["复测凭证"]},
                   q.proof_gap)
    if n == 11:
        hits = q.retrieve("高危整改复测凭证", "青禾", 2)
        return out("只查青禾第 2 版条款", hits, q.retrieve, q.cosine)
    if n == 12:
        return out("核对页码、原句和条款", citation_trial(fields), citation_trial, q.check_citation)
    if n == 13:
        result = q.agent(folder, policy)
        return out(" → ".join(result["轨迹"]), result, q.agent)
    if n == 14:
        # 故意令模型离线，检查降级。网页运行绝不访问模型。
        def unavailable(_):
            raise ConnectionError("offline")
        advice = local_advice(fields, data, "offline", transport=unavailable)
        return out("断开模型，检查是否还能交付", {"模型分支": advice, "规则告警": issues}, local_advice)
    if n == 15:
        return out("当前 Python 运行环境", {"Python": platform.python_version(),
                   "PDF 库": version("pypdf"), "输入检查": readiness(folder)["可以试跑"],
                   "本次运行": "本地文件，无模型请求", "运行位置": "容器" if Path("/.dockerenv").exists() else "宿主环境",
                   "网络隔离": "需通过部署平台或 docker inspect 另行核验"}, readiness)
    if n == 16:
        return out("先制造错误，再验证恢复", diagnostics(folder, policy), diagnostics)
    if n == 17:
        return out("分清两种误报口径", {"面试题 1000 项": q.metrics(80, 20, 45, 855),
                   "内置样本 16 项": q.evaluate(policy)["统计"]}, q.metrics)
    evaluation = q.evaluate(policy)
    if n == 18:
        return out("两种策略跑同一份标注", {k: q.evaluate(k) for k in ("naive", "scoped")}, q.evaluate)
    result = q.agent(folder, policy)
    handoff = handover(result, evaluation)
    if n == 19:
        return out(handoff["动作"], handoff, handover)
    return {**out(handoff["动作"], {"本份报告": result, "整套回归": evaluation}, report),
            "report": report(case, result, evaluation)}


def main():
    parser = argparse.ArgumentParser(description="青禾文档质检实训")
    parser.add_argument("--step", type=int, choices=range(1, 21), default=20)
    parser.add_argument("--case", choices=q.CASES, default="draft")
    parser.add_argument("--policy", choices=["scoped", "naive"], default="scoped")
    parser.add_argument("--folder", type=Path, help="符合模板的本地目录，含 report.pdf 和 assets.docx")
    parser.add_argument("--output", type=Path, help="第 20 步的 Markdown 交付单")
    parser.add_argument("--ollama-model", help="显式启用本机 Ollama，只对随附的合成样本开放")
    parser.add_argument("--json", action="store_true", help="返回包含源码的结构化运行记录")
    args = parser.parse_args()
    if args.folder and args.ollama_model:
        parser.error("自备材料保持离线，禁止调用模型")
    if args.output and args.step != 20:
        parser.error("交付单在第 20 步生成")
    folder = args.folder or q.ROOT / "samples" / args.case
    result = run_step(args.step, "自备材料" if args.folder else args.case, args.policy, folder)
    if args.ollama_model:
        fields, _, data, _ = q.inspect_file(folder)
        result["advice"] = local_advice(fields, data, args.ollama_model)
    if args.output:
        args.output.write_text(result["report"], encoding="utf-8")
    if args.json:
        print(json.dumps(result, ensure_ascii=False))
    else:
        print(result.get("report") or json.dumps(result["data"], indent=2, ensure_ascii=False))
        if "advice" in result:
            print(result["advice"])


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"已暂停检查，请复核输入。{type(error).__name__}　{error}", file=sys.stderr)
        sys.exit(1)
