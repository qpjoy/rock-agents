"""存储层：一个 JSON 文件。换成数据库时，server.py 一行都不用改。"""
import json
import pathlib

DATA = pathlib.Path(__file__).resolve().parent / "data" / "notes.json"


def read_notes() -> list[dict]:
    try:
        return json.loads(DATA.read_text("utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return []


def write_notes(notes: list[dict]) -> None:
    DATA.parent.mkdir(parents=True, exist_ok=True)
    DATA.write_text(json.dumps(notes, ensure_ascii=False, indent=2), "utf-8")
