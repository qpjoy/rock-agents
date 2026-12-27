"""只在新环境联网准备 H14 的中文模型。实验运行本身不访问模型服务。"""
from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen

version = "75c43b069aac4d136ba6bc1122f995fedcfd2781"
base = f"https://huggingface.co/Xenova/bge-small-zh-v1.5/resolve/{version}/"
directory = Path(__file__).resolve().parent / "data/bge"
directory.mkdir(parents=True, exist_ok=True)
for name, remote, expected in [
    ("tokenizer.json", "tokenizer.json", "48cea5d44424912a6fd1ea647bf4fe50b55ab8b1e5879c3275f80e339e8fae26"),
    ("model.onnx", "onnx/model_quantized.onnx", "15b717c382bcb518ba457b93ea6850ede7f4f1cd8937454aa06972366cd19bcc"),
]:
    path = directory / name
    if path.exists() and sha256(path.read_bytes()).hexdigest() == expected:
        print(name, "本机文件已验证")
        continue
    with urlopen(base + remote, timeout=120) as response:
        body = response.read(30_000_000)
    if sha256(body).hexdigest() != expected:
        raise RuntimeError("文件校验未通过，未保存 "+name)
    path.write_bytes(body)
    print(name, "准备完成")
