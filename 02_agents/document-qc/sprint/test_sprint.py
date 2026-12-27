"""在 document-qc 目录使用已激活的 sprint 虚拟环境运行 python sprint/test_sprint.py。"""
import json
import unittest
import shutil
import run


class TestSprint(unittest.TestCase):
    def test_path(self):
        groups = json.loads((run.HERE / "course.json").read_text(encoding="utf-8"))
        self.assertEqual(sum(g["minutes"] for g in groups), 60)
        self.assertEqual(sorted(g["jd"] for g in groups),list(range(1,7)))
        ids = [s["id"] for g in groups for s in g["steps"]]
        self.assertEqual(ids,[f"H{i:02}" for i in range(1,25)])
        for n in range(1,25):
            if n==6 and not shutil.which("tesseract"):
                continue
            if n==14 and not (run.HERE/"data/bge/model.onnx").exists():
                continue
            with self.subTest(n=n):
                a, b = run.run(n,True), run.run(n,False)
                self.assertIn("def h", a["code"])
                self.assertNotEqual(a["data"],b["data"])

    def test_ops(self):
        self.assertEqual(run.h19(True)["HTTP 状态"],422)
        self.assertEqual(run.h19(False)["HTTP 状态"],200)
        self.assertNotEqual(run.h17(True)["系统返回码"],0)
        self.assertEqual(run.h17(False)["系统返回码"],0)
        self.assertEqual(run.h22(True)["可见条款"],[])
        self.assertIn("拒绝",run.h15(True)["实际执行结果"])
        self.assertEqual(run.h15(False)["实际执行结果"]["tool_call_id"], "call_17")
        self.assertTrue(run.h13(True)["未完成"])
        self.assertFalse(run.h13(False)["未完成"])

    @unittest.skipUnless((run.HERE / "data/bge/model.onnx").exists(), "需先下载中文向量模型")
    def test_query(self):
        self.assertEqual(run.h14(True)["字面候选"], [])
        self.assertIn("QH-2.1", run.h14(False)["排序"][0])

    @unittest.skipUnless(shutil.which("tesseract"), "需本机 Tesseract")
    def test_scan(self):
        self.assertTrue(run.h06(False)["正文是否覆盖"])


if __name__=="__main__":
    unittest.main()
