"""从固定的公开教学文件生成离线讲义和源码包，不打包虚拟环境和运行记录。"""
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
project = root / "02_agents/document-qc"
course = json.loads((project / "course.json").read_text(encoding="utf-8"))
lines = ["# 青禾 QC-017 · 从需求到验收的 20 步实操",
         "合成案例。先读示范，运行本步，再对照材料。安装方式见项目 README。",
         "不加参数时使用原稿和核对批次与范围的策略。切换样本使用 --case history、--case fixed 或 --case variant。旧策略使用 --policy naive。"]
for group in course:
    lines.append("## "+group["title"])
    for s in group["steps"]:
        number = int(s["id"][1:])
        link = "http://localhost:4399/coach.html?set=project#"+s["id"]
        lines.extend([f"### [{s['id']} · {s['name']}]({link})　对应面试题 {s['interview']}",
                      "**"+s["question"]+"**", s["answer"], "**动手试试**　"+s["practice"],
                      f"`python lab.py --step {number}`", "**可以追问**　"+s["ask"]])
handout = "\n\n".join(lines)+"\n"
(root / "docs/document-qc.md").write_text(handout, encoding="utf-8")
files = ["README.md", "requirements.txt", "lab.py", "quality.py", "model.py", "make_samples.py",
         "course.json", "rules.json", "gold.json", "Dockerfile", ".dockerignore", "test_lab.py"]
files += ["sprint/"+name for name in ("run.py","api.py","course.json","test_sprint.py","requirements.txt","setup_model.py")]
groups = json.loads((project / "sprint/course.json").read_text(encoding="utf-8"))
def sprint_notes(quick):
    notes = ["# 文档质检 FDE · 面试前一小时", "先读六段示范，盖住答案各讲一遍。描述练习时请只说自己亲手验证过的内容。"]
    for i, group in enumerate(groups,1):
        notes.append(f"## {i}　{group['title']} · {group['minutes']} 分钟")
        for item in group["steps"][:1 if quick else 4]:
            code = item["id"]
            notes.extend([f"### [{code} · {item['label']}](http://localhost:4399/sprint.html#{code})", "**"+item["question"]+"**",
                          item["why"], "**口述示范**　"+item["answer"], "**追问**　"+item["follow"],
                          item["reply"], "**易错点**　"+item["fix"]])
            if not quick:
                notes.append(f"运行对照 `python sprint/run.py {code} --fault`，再运行 `python sprint/run.py {code}`。")
    return "\n\n".join(notes)+"\n"
(root / "docs/面试速读.md").write_text(sprint_notes(True), encoding="utf-8")
for key in ["draft", "history", "fixed", "variant"]:
    files.extend(f"samples/{key}/{name}" for name in ("report.pdf", "assets.docx"))
with ZipFile(root / "docs/document-qc.zip", "w", ZIP_DEFLATED) as archive:
    for name in files:
        archive.writestr("document-qc/"+name, (project / name).read_bytes())
    archive.writestr("document-qc/20-steps.md", handout)
    archive.writestr("document-qc/sprint/24-questions.md", sprint_notes(False))
