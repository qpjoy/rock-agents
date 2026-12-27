"""仅用于重建教学样本。运行质检时无需安装 reportlab 或 python-docx。"""
from pathlib import Path

from docx import Document
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfgen.canvas import Canvas

ROOT = Path(__file__).parent / "samples"
pdfmetrics.registerFont(UnicodeCIDFont("STSong-Light"))


def make(key, batch, count, reported, proof, total, alias="被测单位", duplicate="0"):
    path = ROOT / key
    path.mkdir(parents=True, exist_ok=True)
    pdf = Canvas(str(path / "report.pdf"), pagesize=(595, 842), invariant=1)
    pdf.setTitle("QC-017")
    pages = [
        ("项目摘要", ["报告编号：QC-017", f"{alias}：青禾云平台", "委托方：青禾集团",
                  f"本次发现高危：{reported}", f"资产数量合计：{total}",
                  "结论：巡检台账注明每周三由双人复核备份清单"]),
        ("整改附表", ["资产范围：青禾云平台", f"检查批次：{batch}", f"高危发现数：{count}",
                  f"已整改数：{count}", f"复测凭证：{proof}", "问题编号：R-17"]),
    ]
    for num, (title, lines) in enumerate(pages, 1):
        pdf.setFillColorRGB(.04, .34, .32)
        pdf.roundRect(42, 695, 510, 95, 10, fill=1, stroke=0)
        pdf.setFillColorRGB(1, 1, 1)
        pdf.setFont("STSong-Light", 13)
        pdf.drawString(65, 755, "文档质检实训     /     合成样本     /     QC-017")
        pdf.setFont("STSong-Light", 23)
        pdf.drawString(65, 720, title)
        for i, line in enumerate(lines):
            y = 631 - i * 58
            pdf.setFillColorRGB(.09, .19, .25)
            pdf.setFont("STSong-Light", 14)
            pdf.drawString(60, y, line)
            pdf.setStrokeColorRGB(.82, .87, .87)
            pdf.line(60, y-18, 532, y-18)
        pdf.drawString(60, 65, f"教学用途     /     第 {num} 页")
        pdf.showPage()
    pdf.save()
    doc = Document()
    doc.add_heading("QC-017   资产明细（教学合成）", 0)
    table = doc.add_table(rows=2, cols=3)
    table.style = "Table Grid"
    table.cell(0, 0).merge(table.cell(0, 2)).text = "青禾云平台资产清单"
    for cell, label in zip(table.rows[1].cells, ("资产编号", "数量", "备注")):
        cell.text = label
    for name, qty in [("A", "2"), ("B", "0"), ("B", duplicate)]:
        row = table.add_row().cells
        row[0].text, row[1].text = name, qty
        row[2].add_table(rows=1, cols=1).cell(0, 0).text = "批次 01"
    doc.save(path / "assets.docx")


if __name__ == "__main__":
    make("draft", "本次", 2, 0, "未提供", 3)
    make("history", "上次", 2, 0, "V-001", 2)
    make("fixed", "本次", 2, 2, "V-021", 2)
    make("variant", "本次", 2, 2, "V-022", 2, "受检方", "3")
