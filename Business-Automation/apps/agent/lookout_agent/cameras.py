from __future__ import annotations

import httpx

from lookout_agent.auth import bearer_headers


def fetch_cameras(base_url: str, token: str) -> list[dict]:
    url = f"{base_url.rstrip('/')}/api/agent/cameras"
    response = httpx.get(url, headers=bearer_headers(token), timeout=10.0)
    response.raise_for_status()
    return response.json()["cameras"]
