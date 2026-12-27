FROM python:3.12-slim
WORKDIR /qc
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUTF8=1
COPY requirements.txt .
RUN python -m pip install --no-cache-dir -r requirements.txt
COPY quality.py model.py lab.py rules.json gold.json ./
COPY samples/ samples/
USER 10001:10001
ENTRYPOINT ["python", "-B", "lab.py"]
CMD ["--step", "20", "--case", "draft"]
