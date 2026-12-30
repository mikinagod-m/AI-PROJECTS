from __future__ import annotations

from collections.abc import Callable

import httpx

from lookout_agent.auth import bearer_headers
from lookout_agent.clips import fetch_frigate_clip, post_clip

FRIGATE_LABEL_MAP = {
    "person": "person",
    "car": "vehicle",
    "vehicle": "vehicle",
    "dog": "animal",
    "cat": "animal",
    "animal": "animal",
}


def map_frigate_label(label: str | None) -> str | None:
    if label is None:
        return None
    return FRIGATE_LABEL_MAP.get(label)


def poll_frigate_events(frigate_base_url: str) -> list[dict]:
    url = f"{frigate_base_url.rstrip('/')}/api/events"
    response = httpx.get(url, timeout=10.0)
    response.raise_for_status()
    events = []
    for raw in response.json():
        label = map_frigate_label(raw.get("label"))
        if label is None:
            continue
        if raw.get("end_time") is None:
            continue
        events.append(
            {
                "frigateName": raw["camera"],
                "label": label,
                "startAt": raw["start_time"],
                "endAt": raw["end_time"],
                "frigateEventId": raw["id"],
            }
        )
    return events


def post_event(base_url: str, token: str, event: dict) -> dict:
    url = f"{base_url.rstrip('/')}/api/agent/events"
    response = httpx.post(
        url, headers=bearer_headers(token), json=event, timeout=10.0
    )
    response.raise_for_status()
    return response.json()


def push_event_with_clip(
    api: str,
    token: str,
    frigate: str,
    event: dict,
    uploaded: set[str],
    probe: Callable[[str], float] | None = None,
) -> None:
    if event.get("endAt") is None:
        return
    fid = event.get("frigateEventId")
    if not fid or fid in uploaded:
        return
    posted = post_event(api, token, event)
    event_id = posted.get("eventId")
    if not event_id:
        return
    clip_bytes = fetch_frigate_clip(frigate, fid)
    result = post_clip(api, token, event_id, clip_bytes, probe=probe)
    if result.get("ok") or result.get("error") == "too_long":
        uploaded.add(fid)
