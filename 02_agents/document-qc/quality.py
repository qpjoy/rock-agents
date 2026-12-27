"""青禾 QC-017 教学项目。只处理约定模板的可信本地样本。"""
import json
import math
import re
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent
RULES = json.loads((ROOT / "rules.json").read_text(encoding="utf-8"))
TEMPLATES = {"甲版": "被测单位", "乙版": "受检方"}
CHECKS = ("合计不符", "同号冲突", "同批矛盾", "缺少凭证")
CASES = ("draft", "history", "fixed", "variant")


def pdf_fields(path):
    """将每个值与页号、原句一起保存。仅支持有文本层的两页模板。"""
    pages = PdfReader(path).pages
    if len(pages) != 2:
        raise ValueError("页数与模板不符，请人工复核")
    fields = {}
    for page_no, page in enumerate(pages, 1):
        lines = (page.extract_text() or "").splitlines()
        if not any("：" in s for s in lines):
            raise ValueError(f"第 {page_no} 页没有可读字段，需 OCR 或人工核对")
        for line in lines:
            label, sep, value = line.strip().partition("：")
            if not sep:
                continue
            if label in fields or not value.strip():
                raise ValueError(f"{label} 重复或为空，停止自动判断")
            fields[label] = {"value": value.strip(), "page": page_no, "quote": line.strip()}
    return fields


def word_rows(path):
    """只取第一张顶层表的直属行、直属段落。表头与备注中的嵌套表不计数。"""
    w = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    with ZipFile(path) as archive:
        xml = ET.fromstring(archive.read("word/document.xml"))
    tables = xml.findall(f"{w}body/{w}tbl")
    if len(tables) != 1:
        raise ValueError("应有一张顶层资产表")
    rows, header = [], False
    for n, tr in enumerate(tables[0].findall(w+"tr"), 1):
        cells = ["".join(t.text or "" for t in cell.findall(f"{w}p/{w}r/{w}t")).strip()
                 for cell in tr.findall(w+"tc")]
        if not header:
            header = cells[:2] == ["资产编号", "数量"]
            continue
        if len(cells) != 3 or not cells[0] or not re.fullmatch(r"[0-9]+", cells[1]):
            raise ValueError(f"表 1 第 {n} 行不完整，不自动填零")
        rows.append({"row": n, "id": cells[0], "qty": int(cells[1])})
    if not rows:
        raise ValueError("未找到资产明细")
    return rows


def normalize(fields):
    """委托方与被测对象属于不同的业务角色。"""
    matched = [name for name, key in TEMPLATES.items() if key in fields]
    if len(matched) != 1:
        raise ValueError("未知或歧义模板，请复核")
    template = matched[0]
    labels = {"subject": TEMPLATES[template], "scope": "资产范围", "batch": "检查批次",
              "summary": "本次发现高危", "found": "高危发现数", "closed": "已整改数",
              "proof": "复测凭证", "total": "资产数量合计", "comment": "结论",
              "number": "报告编号", "risk": "问题编号"}
    data = {"template": template}
    for field, label in labels.items():
        if label not in fields:
            raise ValueError(f"缺少必填字段 {label}")
        value = fields[label]["value"]
        if field in ("summary", "found", "closed", "total"):
            if not re.fullmatch("[0-9]+", value):
                raise ValueError(f"{label} 不是非负整数")
            value = int(value)
        data[field] = value
    if data["batch"] not in ("本次", "上次") or data["closed"] > data["found"]:
        raise ValueError("检查批次或整改数量需要人工核对")
    return data


def assets(rows):
    seen, repeats, conflicts = {}, [], []
    for item in rows:
        key, qty = item["id"], item["qty"]
        if type(qty) is not int or qty < 0 or not key.strip():
            raise ValueError("编号或数量无效")
        if key in seen:
            target = repeats if seen[key] == qty else conflicts
            target.append(item["row"])
        else:
            seen[key] = qty
    return {"唯一资产": seen, "重复行": repeats, "冲突行": conflicts,
            "合计": None if conflicts else sum(seen.values())}


def contradiction(data, policy):
    same = data["batch"] == "本次" and data["subject"] == data["scope"]
    comparable = policy == "naive" or same
    return comparable and data["summary"] != data["found"]


def proof_gap(data):
    return data["closed"] > 0 and not re.fullmatch(r"V-[0-9]{3}", data["proof"])


def classify(data, totals, policy):
    issues = []
    if totals["冲突行"]:
        issues.append("同号冲突")
    elif data["total"] != totals["合计"]:
        issues.append("合计不符")
    if contradiction(data, policy):
        issues.append("同批矛盾")
    if proof_gap(data):
        issues.append("缺少凭证")
    return issues


def cosine(a, b):
    """中文相邻二字组成稀疏词频向量。这是字面相似性基线。"""
    def vector(text):
        text = re.sub(r"\W", "", text)
        return Counter(zip(text, text[1:]))
    x, y = vector(a), vector(b)
    dot = sum(x[k]*y[k] for k in x)
    norm = math.sqrt(sum(v*v for v in x.values()) * sum(v*v for v in y.values()))
    return round(dot / norm, 4) if norm else 0.0


def retrieve(query, org, edition):
    eligible = [r for r in RULES if r["org"] == org and r["edition"] == edition]
    ranked = [dict(r, score=cosine(query, r["text"])) for r in eligible]
    return sorted((r for r in ranked if r["score"] > 0), key=lambda r: -r["score"])


def check_citation(citation, fields, rules):
    """从任务允许的片段中校验整句和条款。校验通过不代表语义正确。"""
    if not isinstance(citation, dict):
        return False
    evidence = fields.get("复测凭证")
    return bool(evidence and citation.get("page") == evidence["page"]
                and citation.get("quote") == evidence["quote"]
                and any(r["id"] == citation.get("rule") for r in rules))


def inspect_file(folder):
    fields = pdf_fields(folder / "report.pdf")
    rows = word_rows(folder / "assets.docx")
    return fields, rows, normalize(fields), assets(rows)


def agent(folder, policy="scoped", budget=6):
    """受限的规则型 Agent。只读工具按观察结果选择，超出预算明确转人。"""
    trace, plan, evidence = [], ["读取材料"], []
    issues, data, totals = [], {}, {}
    while plan and len(trace) < budget:
        tool = plan.pop(0)
        trace.append(tool)
        if tool == "读取材料":
            fields, rows, data, totals = inspect_file(folder)
            plan.append("核对数据")
        elif tool == "核对数据":
            issues = classify(data, totals, policy)
            if "缺少凭证" in issues:
                plan.append("查复测条款")
            if "同批矛盾" in issues:
                plan.append("比对两页")
            if any(name in issues for name in ("合计不符", "同号冲突")):
                plan.append("定位明细")
        elif tool == "查复测条款":
            hits = retrieve("高危整改复测凭证", "青禾", 2)
            if not hits or hits[0]["id"] != "QH-2.1":
                raise ValueError("没有查到适用条款，人工核对")
            citation = {**fields["复测凭证"], "rule": hits[0]["id"]}
            if not check_citation(citation, fields, hits[:1]):
                raise ValueError("引用校验失败")
            evidence.append(f"PDF 第 {citation['page']} 页 · {citation['quote']} · {citation['rule']}")
        elif tool == "比对两页":
            evidence.append(f"PDF 第 1 页本次 {data['summary']} 项，第 2 页{data['batch']} {data['found']} 项")
        elif tool == "定位明细":
            total = "待确认" if totals["冲突行"] else totals["合计"]
            evidence.append(f"Word 表 1 行 {[r['row'] for r in rows]} · 冲突行 {totals['冲突行']} · "
                            f"去重合计 {total} · PDF 声明 {data['total']}")
    status = "工具预算耗尽，转人工" if plan else "退回复核" if issues else "自动项通过，等人工签收"
    return {"报告": data.get("number"), "策略": policy, "轨迹": trace, "告警": issues,
            "证据": evidence, "未完成": plan, "状态": status}


def metrics(tp, fn, fp, tn):
    def ratio(n, d):
        return f"{n/d:.1%}" if d else "无分母"
    return {"TP": tp, "FN": fn, "FP": fp, "TN": tn,
            "漏检率": ratio(fn, tp+fn), "误报率": ratio(fp, fp+tn),
            "精确率": ratio(tp, tp+fp), "召回率": ratio(tp, tp+fn),
            "告警中误报占比": ratio(fp, tp+fp)}


def evaluate(policy):
    gold = json.loads((ROOT / "gold.json").read_text(encoding="utf-8"))
    if set(gold) != set(CASES) or any(set(v)-set(CHECKS) for v in gold.values()):
        raise ValueError("标注缺项或标签无效")
    errors, tp, fn, fp, tn = [], 0, 0, 0, 0
    for case, expected in gold.items():
        predicted = agent(ROOT / "samples" / case, policy)
        if predicted["未完成"]:
            raise ValueError("未执行完，拒绝统计")
        for label in CHECKS:
            target, hit = label in expected, label in predicted["告警"]
            tp += int(target and hit)
            fn += int(target and not hit)
            fp += int(not target and hit)
            tn += int(not target and not hit)
            if target != hit:
                errors.append(f"{case} · {label} · {'漏检' if target else '误报'}")
    return {"统计": metrics(tp, fn, fp, tn), "差异": errors, "教学门槛": "通过" if not errors else "未通过"}
