export function metrics(batch) {
  return batch.turns.map(turn => {
    const rows = batch.rows.filter(s => s.traceId === turn.traceId);
    const find = type => rows.find(s => s.type === type);
    const gen = find("GENERATION");
    return {
      case: turn.id, version: turn.version, steps: rows.length,
      rootMs: Math.round(find("AGENT").ms), weatherMs: find("TOOL") ? Math.round(find("TOOL").ms) : "-",
      errors: rows.filter(s => s.level === "ERROR").length, evidenceDay: find("SPAN")?.output.day ?? "-",
      answer: turn.answer.advice ?? turn.answer.status, score: turn.score,
      tokens: gen ? gen.tokens ?? "未知" : 0, usd: gen ? gen.usd ?? "未知" : 0
    };
  });
}

export function report(batch, focus) {
  const list = metrics(batch);
  console.table(list);
  const durations = list.map(s => s.rootMs).sort((a,b) => a-b);
  const p95 = durations[Math.ceil(durations.length * 0.95)-1];
  const sum = field => list.some(s => typeof s[field] !== "number") ? "未知"
    : Number(list.reduce((n,s) => n+s[field], 0).toFixed(8));
  console.log("请求数", list.length, "含 ERROR", list.filter(s => s.errors).length,
    "业务不符", list.filter(s => !s.score).length, "P95(ms)", p95, "生成 Token", sum("tokens"), "生成 USD", sum("usd"));
  const chosen = batch.turns.find(t => t.id === focus);
  if (!chosen) throw new Error("本批没有该案例，请用第 3 课重新采集");
  const rows = batch.rows.filter(s => s.traceId === chosen.traceId);
  console.log("Trace", chosen.traceId, "（缩进表示父子归属，同级顺序不代表时间线）");
  function tree(parent, depth) {
    for (const s of rows.filter(row => row.parent === parent)) {
      console.log("  ".repeat(depth) + s.type, s.name, s.level, s.ms.toFixed(1) + "ms",
        JSON.stringify(s.input ?? null), "→", JSON.stringify(s.output ?? null));
      tree(s.id, depth + 1);
    }
  }
  tree(null, 0);
}

export function regression(batch, ids) {
  const rows = metrics(batch);
  const result = {};
  for (const version of ["v1", "v2"]) {
    const group = rows.filter(s => s.version === version);
    if (group.length !== ids.length || group.some((s,i) => s.case !== ids[i])) throw new Error("版本对照缺题、重题或顺序不符");
    const failures = group.filter(s => s.score !== 1).map(s => s.case);
    const slow = group.filter(s => s.rootMs >= 800).map(s => s.case);
    console.log(version, "通过", group.length - failures.length + "/" + group.length,
      "业务不符", failures.join(",") || "无", "≥800ms 提醒", slow.join(",") || "无");
    result[version] = failures;
  }
  return result;
}
