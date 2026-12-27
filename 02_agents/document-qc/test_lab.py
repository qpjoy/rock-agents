"""在项目目录运行 python -m unittest -v。所有模型结果由测试构造。"""
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import quality as q
from lab import run_step, handover
from model import local_advice

DRAFT = q.ROOT / "samples/draft"


class ProjectTests(unittest.TestCase):
    def test_steps_and_samples(self):
        course = json.loads((q.ROOT / "course.json").read_text(encoding="utf-8"))
        lessons = [s for g in course for s in g["steps"]]
        self.assertEqual([s["id"] for s in lessons], [f"P{i:02}" for i in range(1, 21)])
        self.assertEqual({s["interview"] for s in lessons}, {f"F{i:02}" for i in range(1, 21)})
        for case in q.CASES:
            for policy in ("scoped", "naive"):
                for i in range(1, 21):
                    with self.subTest(case=case, policy=policy, n=i):
                        row = run_step(i, case, policy, q.ROOT / "samples" / case)
                        self.assertIn("def ", row["code"])
                        self.assertTrue(row["data"])
                        if i == 20:
                            self.assertIn("复核人", row["report"])

    def test_extraction(self):
        fields, rows, data, total = q.inspect_file(DRAFT)
        self.assertEqual(fields["复测凭证"]["page"], 2)
        self.assertEqual([r["row"] for r in rows], [3, 4, 5])
        self.assertEqual(total["唯一资产"], {"A": 2, "B": 0})
        self.assertEqual(total["合计"], 2)
        self.assertEqual(data["subject"], "青禾云平台")
        self.assertEqual(data["summary"], 0)
        _, _, other, totals = q.inspect_file(q.ROOT / "samples/variant")
        self.assertEqual(other["subject"], data["subject"])
        self.assertIsNone(totals["合计"])
        self.assertEqual(totals["冲突行"], [5])

    def test_missing_or_conflicting_input(self):
        fields = q.pdf_fields(DRAFT / "report.pdf")
        with self.assertRaises(ValueError):
            q.normalize({**fields, "受检方": fields["被测单位"]})
        with self.assertRaises(ValueError):
            q.assets([{"id":"B", "qty":None, "row":4}])
        with TemporaryDirectory() as empty, self.assertRaises(FileNotFoundError):
            q.agent(Path(empty))

    def test_scope_and_budget(self):
        old = q.ROOT / "samples/history"
        self.assertEqual(q.agent(old, "naive")["告警"], ["同批矛盾"])
        self.assertEqual(q.agent(old)["告警"], [])
        self.assertEqual(q.agent(DRAFT)["告警"], ["合计不符", "同批矛盾", "缺少凭证"])
        self.assertEqual(q.agent(DRAFT, budget=1)["未完成"], ["核对数据"])
        self.assertTrue(q.agent(DRAFT, budget=2)["未完成"])
        data = q.inspect_file(DRAFT)[2]
        self.assertFalse(q.contradiction({**data, "scope":"别的对象"}, "scoped"))

    def test_retrieval_and_model(self):
        fields, _, data, _ = q.inspect_file(DRAFT)
        self.assertFalse(q.retrieve("高危", "未知机构", 2))
        hits = q.retrieve("高危整改复测凭证", "青禾", 2)
        self.assertEqual(hits[0]["id"], "QH-2.1")
        self.assertTrue(all(r["org"] == "青禾" and r["edition"] == 2 for r in hits))
        def mock(page):
            def send(payload):
                self.assertNotIn("青禾集团", str(payload))
                advice = {"page":page, "quote":"复测凭证：未提供", "rule":"QH-2.1", "advice":"请补证"}
                return {"choices":[{"message":{"content":json.dumps(advice)}}]}
            return send
        self.assertIn("请补证", local_advice(fields,data,"mock",transport=mock(2)))
        self.assertIn("转人工", local_advice(fields,data,"mock",transport=mock(99)))
        with patch("model.post_local", side_effect=OSError):
            self.assertIn("保留规则", local_advice(fields,data,"mock"))

    def test_gate(self):
        self.assertEqual(q.metrics(80,20,45,855)["告警中误报占比"],"36.0%")
        self.assertEqual(q.metrics(0,0,0,0)["精确率"],"无分母")
        current, old = q.evaluate("scoped"), q.evaluate("naive")
        self.assertEqual(current["差异"], [])
        self.assertEqual(current["统计"]["TP"],4)
        self.assertEqual(old["差异"], ["history · 同批矛盾 · 误报"])
        self.assertIn("暂缓", handover(q.agent(DRAFT),current)["动作"])
        fixed = q.agent(q.ROOT / "samples/fixed")
        self.assertIn("提交人工", handover(fixed,current)["动作"])
        self.assertIn("暂缓", handover(fixed,old)["动作"])


if __name__ == "__main__":
    unittest.main()
