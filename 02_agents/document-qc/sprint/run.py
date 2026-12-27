"""本机合成案例。python sprint/run.py H14 --fault 可重复运行。"""
from pathlib import Path
import argparse
import inspect
import json
import sys
import math
import re
import shutil
import subprocess
import socket
from collections import Counter
from xml.etree import ElementTree as ET
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import quality as q
import lab
from model import local_advice

DRAFT = q.ROOT / "samples/draft"
HISTORY = q.ROOT / "samples/history"
FIXED = q.ROOT / "samples/fixed"
QUERY = "高风险项修好以后，要交什么证明？"


def h01(fault):
    policy = "naive" if fault else "scoped"
    return {"原稿": q.agent(DRAFT, policy)["告警"],
            "历史附表": q.agent(HISTORY, policy)["告警"],
            "修订稿": q.agent(FIXED, policy)["告警"]}


def h02(fault):
    # 没有正常件时，无法知道系统会不会随便报警。
    reports = [DRAFT] if fault else [DRAFT, FIXED, HISTORY]
    flagged = [bool(q.agent(p)["告警"]) for p in reports]
    return {"样本数": len(reports), "提示数": sum(flagged), "无告警样本数": flagged.count(False),
            "还要做什么": "请审核员确认正反例标注" if False in flagged else "先补一份正常报告"}


def h03(fault):
    days, original, testing = 10, 6, 2
    additions = 5 if fault else 1
    remaining = days - original - testing - additions
    return {"演练假设": "1 人，每种新增模板 1 天，测试 2 天",
            "本期增加模板": additions, "剩余人天": remaining,
            "方案": "拆期或更换同等工作量" if remaining < 0 else "保留复验时间"}


def h04(fault):
    # 合成工时数据，单位为分钟
    manual = 20
    alerts = 14 if fault else 3
    assisted = 2 + alerts * 1.5 + 4
    return {"直接人工": manual, "机器处理": 2, "人工复核": alerts*1.5,
            "返工": 4, "节省分钟": manual-assisted, "仍需验证": "重大漏检不能恶化"}


def h05(fault):
    fields = q.pdf_fields(DRAFT / "report.pdf")
    rows = q.word_rows(DRAFT / "assets.docx")
    key = "委托方" if fault else "被测单位"
    return {"选取字段": key, "原始记录": fields[key], "资产范围": fields["资产范围"]["value"],
            "对象对齐": fields[key]["value"] == fields["资产范围"]["value"],
            "Word 行号": [r["row"] for r in rows]}


def h06(fault):
    import pypdfium2 as pdfium
    from io import BytesIO
    # 用真实 PDF 的渲染图模拟正文只有图片的情况。
    page = pdfium.PdfDocument(str(DRAFT / "report.pdf"))[0]
    image = page.render(scale=3).to_pil()
    data = BytesIO()
    image.save(data, format="PNG")
    text = "QC-017"
    if not fault:
        binary = shutil.which("tesseract")
        if not binary:
            raise RuntimeError("需要 Tesseract 和 chi_sim 语言包")
        out = subprocess.run([binary,"stdin","stdout","-l","chi_sim+eng","--psm","6"],
                             input=data.getvalue(), capture_output=True, timeout=15, check=True)
        text = re.sub(r"[ \t]", "", out.stdout.decode())
    return {"识别片段": text, "正文是否覆盖": "高危" in text,
            "复核提示": "识别出的编号、数字仍要和图像核对"}


def h07(fault):
    file = DRAFT / "assets.docx"
    w = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    with ZipFile(file) as arc:
        doc = ET.fromstring(arc.read("word/document.xml"))
    if fault:
        return {"把所有层级的行都算进去": len(doc.findall(".//"+w+"tr")),
                "问题": "标题、表头和备注中的小表也被统计"}
    table = doc.find(f"{w}body/{w}tbl")
    return {"合并标题跨度": table.find(".//"+w+"gridSpan").get(w+"val"),
            "顶层行": len(table.findall(w+"tr")), "实际资产行": q.word_rows(file)}


def h08(fault):
    fields = q.pdf_fields(q.ROOT / "samples/variant/report.pdf")
    subject = q.normalize(fields)["subject"]
    header = f"{subject} / {fields['检查批次']['value']} / 高危发现数"
    values = ["2 项", "已整改 2 项"]
    return {"识别模板": q.normalize(fields)["template"],
            "索引片段": values if fault else [header+" / "+v for v in values]}


def h09(fault):
    root = DRAFT if fault else FIXED
    fields, _, data, totals = q.inspect_file(root)
    return {"摘要": data["summary"], "附表发现": data["found"],
            "未关闭": data["found"] - data["closed"],
            "待复核项": q.classify(data, totals, "scoped")}


def h10(fault):
    text = "安芯系统已完城检查。该系统可能不满足要求。"
    terms = set() if fault else {"安芯"}
    suggestions = {"安芯":"安心", "完城":"完成"}
    return {"原句": text, "建议修改": {a:b for a,b in suggestions.items() if a in text and a not in terms},
            "人工确认": [s for s in ("该系统","可能") if s in text]}


def h11(fault):
    a = "巡检台账注明每周三由双人复核备份清单"
    b = a.replace("周三","周五")
    shared = "本次评估依据双方约定范围开展，结论仅适用于报告列明的时间及对象。" if fault else ""
    return {"余弦相似度": q.cosine(shared+a, shared+b), "原句": a, "对照片段": b,
            "结论": "需核对来源与日期，不能按分数认定抄袭"}


def h12(fault):
    # 将教学面试数据与真实运行的四个样本分开。
    policy = "naive" if fault else "scoped"
    return {"面试 1000 项": q.metrics(80,20,45,855),
            "四份样本实测": q.evaluate(policy)}


def h13(fault):
    return q.agent(DRAFT, budget=2 if fault else 6)


def embed(texts):
    import numpy as np
    import onnxruntime as rt
    from tokenizers import Tokenizer
    rt.disable_telemetry_events()
    path = HERE / "data/bge"
    if not (path / "model.onnx").exists():
        raise RuntimeError("请在项目目录先运行 python sprint/setup_model.py")
    tokenizer = Tokenizer.from_file(str(path / "tokenizer.json"))
    tokenizer.enable_padding()
    tokens = tokenizer.encode_batch(texts)
    inputs = {name: np.array([getattr(t, attr) for t in tokens],dtype=np.int64)
              for name, attr in [("input_ids","ids"),("attention_mask","attention_mask"),
                                 ("token_type_ids","type_ids")]}
    session = rt.InferenceSession(str(path / "model.onnx"), providers=["CPUExecutionProvider"])
    vectors = session.run(None,inputs)[0][:,0,:]  # 取每句首个位置的表示
    return vectors / np.linalg.norm(vectors, axis=1, keepdims=True)


def h14(fault):
    if fault:
        return {"问题": QUERY, "字面候选": q.retrieve(QUERY,"青禾",2)}
    docs = [r for r in q.RULES if r["org"]=="青禾" and r["edition"]==2]
    vectors = embed([QUERY] + [r["text"] for r in docs])
    scores = vectors[1:] @ vectors[0]  # 已归一化，点积就是余弦
    rank = sorted(range(len(docs)), key=lambda i:-scores[i])
    return {"问题": QUERY, "向量维度": len(vectors[0]),
            "排序": [f"{docs[i]['id']} · {scores[i]:.3f} · {docs[i]['text']}" for i in rank]}


def execute_call(call):
    name = call["function"]["name"]
    args = json.loads(call["function"]["arguments"])
    if name != "lookup" or not isinstance(args,dict) or set(args)!={"query"}:
        raise ValueError("拒绝未授权工具或额外参数")
    if not isinstance(args["query"], str) or not 1 <= len(args["query"]) <= 80:
        raise ValueError("问题格式有误")
    hits = q.retrieve(args["query"], "青禾", 2)
    return {"role":"tool", "tool_call_id":call["id"],
            "content":json.dumps(hits[:1],ensure_ascii=False)}


def h15(fault):
    # 模型消息为固定测试输入，工具校验、检索和组装返回消息实际执行。
    args = {"query":"复测凭证"}
    if fault:
        args["org"] = "海棠"
    call = {"id":"call_17", "type":"function",
            "function":{"name":"lookup", "arguments":json.dumps(args,ensure_ascii=False)}}
    try:
        result = execute_call(call)
    except ValueError as err:
        result = str(err)
    return {"模型消息样例":call, "实际执行结果":result}


def h16(fault):
    fields = q.pdf_fields(DRAFT / "report.pdf")
    rules = q.retrieve("高危整改复测凭证","青禾",2)[:1]
    claim = {"page":99 if fault else 2,"quote":"复测凭证：未提供","rule":"QH-2.1"}
    valid = q.check_citation(claim,fields,rules)
    return {"待验证引用":claim, "证据位置":fields["复测凭证"],
            "下一步":"复核语义" if valid else "拒绝该引用并重新取证"}


def h17(fault):
    # 只对进程自身的临时回环端口做连通性检查。
    with socket.socket() as service:
        service.bind(("127.0.0.1",0))
        addr = service.getsockname()
        if not fault:
            service.listen()
        with socket.socket() as client:
            client.settimeout(1)
            code = client.connect_ex(addr)
    return {"临时地址":str(addr),"系统返回码":code,
            "定位":"TCP 已通，下一步检查 HTTP" if code==0 else "端口未监听，先查进程和绑定地址"}


def h18(fault):
    path = q.ROOT / "samples" / ("variant" if fault else "draft")
    rows = q.word_rows(path / "assets.docx")
    return {"明细": rows, "按编号核对": q.assets(rows)}


def h19(fault):
    from fastapi.testclient import TestClient
    from api import app
    with TestClient(app) as client:
        body = {"case":"unknown" if fault else "draft"}
        response = client.post("/audit", json=body)
    return {"请求":body, "HTTP 状态":response.status_code,"响应":response.json()}


def h20(fault):
    # 读取同一组演练日志，区分排队与推理耗时。
    times = [12,14,13,21,16,800,1200,1600] if fault else [12,14,13,21,16,14,15,12]
    logs = [dict(request=f"req-{i}",wait=w,infer=240) for i,w in enumerate(times)]
    latency = sorted(r["wait"]+r["infer"] for r in logs)
    return {"教学日志中最慢的请求":max(logs,key=lambda r:r["wait"]+r["infer"]),
            "P95 毫秒":latency[math.ceil(.95*len(logs))-1],
            "请求数":len(logs), "说明":"演练数据，非线上压测"}


def h21(fault):
    # 演练部署清单，不把配置检查当作网络隔离的实测证明。
    plan = {"解析":"内网", "向量":"公网" if fault else "内网","生成":"内网","日志":"内网"}
    blockers = [key for key,value in plan.items() if value!="内网"]
    return {"数据路径":plan, "拒绝上线的环节":blockers,
            "后续验证":"断网冷启动，核对出口、备份与访问记录"}


def h22(fault):
    identity = {"org":"青禾", "role":"reviewer"}
    target = "海棠" if fault else "青禾"
    allowed = identity["role"]=="reviewer" and target==identity["org"]
    hits = q.retrieve("复测凭证",identity["org"],2) if allowed else []
    event = {"request":"qc-17","status":"ok" if allowed else "denied"}
    return {"授权通过":allowed, "可见条款":[r["id"] for r in hits], "白名单日志":event}


def h23(fault):
    fields, _, data, _ = q.inspect_file(DRAFT)
    def fixture(payload):
        if fault:
            raise ConnectionError("模拟离线")
        item = {"page":2,"rule":"QH-2.1","quote":"复测凭证：未提供","advice":"请复核人补充复测编号"}
        return {"choices":[{"message":{"content":json.dumps(item)}}]}
    return {"模拟模型":local_advice(fields,data,"fixture",transport=fixture),
            "保留硬规则":q.agent(DRAFT)["告警"]}


def h24(fault):
    policy = "naive" if fault else "scoped"
    stats = q.evaluate(policy)
    return {"版本回归":stats, "原稿":lab.handover(q.agent(DRAFT,policy),stats)["动作"],
            "修订稿":lab.handover(q.agent(FIXED,policy),stats)["动作"]}

def run(number, fault):
    fn = globals()[f"h{number:02}"]
    extras = {1:[q.contradiction],5:[q.pdf_fields],7:[q.word_rows],8:[q.normalize],
              9:[q.classify],11:[q.cosine],12:[q.metrics],13:[q.agent],14:[embed],
              15:[execute_call],16:[q.check_citation],18:[q.assets],23:[local_advice],24:[q.evaluate]}
    source = "\n".join(inspect.getsource(f) for f in [fn]+extras.get(number,[]))
    if number == 19:
        source += "\n"+(HERE/"api.py").read_text(encoding="utf8")
    return {"data":fn(fault),"code":source}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("id", choices=[f"H{i:02}" for i in range(1,25)])
    parser.add_argument("--fault", action="store_true")
    args = parser.parse_args()
    print(json.dumps(run(int(args.id[1:]),args.fault), ensure_ascii=False, indent=2))
