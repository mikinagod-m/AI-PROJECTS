# Railway monorepo entry (AI-PROJECTS). Builds xau-story/tv-bridge without a Root Directory setting.
FROM python:3.13-slim

WORKDIR /app

COPY xau-story/tv-bridge/requirements-bridge.txt requirements.txt
RUN pip install --no-cache-dir -r requirements.txt || true

COPY xau-story/tv-bridge/core.py xau-story/tv-bridge/bridge_app.py ./

ENV HOST=0.0.0.0

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:%s/health' % __import__('os').environ.get('PORT', '8080'))"

CMD ["python", "bridge_app.py"]