# run.py —— Python 课程运行器
# 用法:  python run.py 01     （运行第 01 课的 main.py）
#        python run.py        （列出全部课程）
import subprocess
import sys
import pathlib

root = pathlib.Path(__file__).resolve().parent
lessons_dir = root / "lessons"
lessons = sorted(p.name for p in lessons_dir.iterdir() if p.is_dir() and p.name[:2].isdigit())

arg = sys.argv[1] if len(sys.argv) > 1 else None

if not arg:
    print("\n📚 全部课程（python run.py <编号> 开始学习）：\n")
    for l in lessons:
        print(f"   {l[:2]}  {l[3:]}")
    print("\n例如：python run.py 01\n")
    sys.exit(0)

num = arg.zfill(2)
match = next((l for l in lessons if l.startswith(num + "-")), None)
if not match:
    print(f"❌ 找不到第 {num} 课。运行 python run.py 查看全部课程。")
    sys.exit(1)

entry = lessons_dir / match / "main.py"
print(f"\n🚀 正在运行 lessons/{match}/main.py ...")
sys.exit(subprocess.run([sys.executable, str(entry)], cwd=root).returncode)
