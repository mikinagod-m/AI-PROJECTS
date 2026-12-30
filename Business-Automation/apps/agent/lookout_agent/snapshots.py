from __future__ import annotations

import httpx

from lookout_agent.auth import bearer_headers

MAX_SNAPSHOT_BYTES = 500 * 1024


def assert_snapshot_allowed(size: int) -> dict:
    if size > MAX_SNAPSHOT_BYTES:
        return {"ok": False, "error": "too_large"}
    return {"ok": True}


def fetch_frigate_snapshot(frigate_base_url: str, frigate_name: str) -> bytes:
    url = f"{frigate_base_url.rstrip('/')}/api/{frigate_name}/latest.jpg"
    response = httpx.get(url, timeout=10.0)
    response.raise_for_status()
    return response.content


def put_snapshot(
    base_url: str,
    token: str,
    frigate_name: str,
    jpeg: bytes,
) -> int:
    allowed = assert_snapshot_allowed(len(jpeg))
    if not allowed["ok"]:
        return 400
    url = f"{base_url.rstrip('/')}/api/agent/snapshots/{frigate_name}"
    response = httpx.put(
        url,
        headers={**bearer_headers(token), "Content-Type": "image/jpeg"},
        content=jpeg,
        timeout=10.0,
    )
    return response.status_code
