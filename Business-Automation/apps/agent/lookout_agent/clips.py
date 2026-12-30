from __future__ import annotations

import os
import subprocess
import tempfile
from collections.abc import Callable

import httpx

from lookout_agent.auth import bearer_headers

MAX_DURATION_S = 20

ProbeFn = Callable[[str], float]


def assert_clip_allowed(duration_s: float) -> dict:
    if duration_s > MAX_DURATION_S:
        return {"ok": False, "error": "too_long"}
    return {"ok": True}


def ffprobe_duration(path: str) -> float:
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "csv=p=0",
            path,
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return float(result.stdout.strip())


def probe_duration_s(path: str, probe: ProbeFn | None = None) -> float | None:
    runner = probe or ffprobe_duration
    try:
        return float(runner(path))
    except (OSError, subprocess.CalledProcessError, ValueError, TypeError, RuntimeError):
        return None


def fetch_frigate_clip(frigate_base_url: str, frigate_event_id: str) -> bytes:
    url = f"{frigate_base_url.rstrip('/')}/api/events/{frigate_event_id}/clip.mp4"
    response = httpx.get(url, timeout=15.0)
    response.raise_for_status()
    return response.content


def post_clip(
    base_url: str,
    token: str,
    event_id: str,
    clip_bytes: bytes,
    probe: ProbeFn | None = None,
) -> dict:
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as tmp:
            tmp.write(clip_bytes)
            tmp_path = tmp.name
        duration = probe_duration_s(tmp_path, probe=probe)
        if duration is None:
            return {"ok": False, "error": "probe_failed"}
        allowed = assert_clip_allowed(duration)
        if not allowed["ok"]:
            return allowed
        url = f"{base_url.rstrip('/')}/api/agent/clips"
        response = httpx.post(
            url,
            headers=bearer_headers(token),
            data={"eventId": event_id, "durationS": str(duration)},
            files={"file": ("clip.mp4", clip_bytes, "video/mp4")},
            timeout=30.0,
        )
        return {"ok": response.is_success, "status": response.status_code}
    finally:
        if tmp_path:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass
