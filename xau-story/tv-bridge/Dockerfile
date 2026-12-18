FROM python:3.13-slim

WORKDIR /app

COPY requirements-bridge.txt requirements.txt
RUN pip install --no-cache-dir -r requirements.txt || true

COPY core.py bridge_app.py ./

ENV HOST=0.0.0.0
ENV PORT=8080

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/health')"

CMD ["python", "bridge_app.py"]
