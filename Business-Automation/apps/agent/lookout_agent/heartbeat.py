import httpx

from lookout_agent.auth import bearer_headers


def post_heartbeat(base_url: str, token: str) -> int:
    url = f"{base_url.rstrip('/')}/api/agent/heartbeat"
    response = httpx.post(url, headers=bearer_headers(token), timeout=10.0)
    return response.status_code
