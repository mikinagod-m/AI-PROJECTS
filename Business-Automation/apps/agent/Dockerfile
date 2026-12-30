FROM python:3.12-slim
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*
COPY pyproject.toml ./
COPY lookout_agent ./lookout_agent
RUN pip install --no-cache-dir .
CMD ["python", "-m", "lookout_agent"]
