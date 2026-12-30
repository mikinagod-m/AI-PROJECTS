from __future__ import annotations

import os
import time

from lookout_agent.cameras import fetch_cameras
from lookout_agent.events import poll_frigate_events, push_event_with_clip
from lookout_agent.frigate import apply_frigate_config, merge_cameras_into_config
from lookout_agent.heartbeat import post_heartbeat
from lookout_agent.snapshots import assert_snapshot_allowed, fetch_frigate_snapshot, put_snapshot

HEARTBEAT_S = 30
EVENTS_S = 5
CAMERAS_S = 60
SNAPSHOTS_S = 5


def due(last: float | None, now: float, interval: float) -> bool:
    return last is None or now - last >= interval


def run_forever() -> None:
    api = os.environ["LOOKOUT_API_URL"]
    token = os.environ["LOOKOUT_SITE_TOKEN"]
    frigate = os.environ.get("FRIGATE_URL", "http://frigate:5000")
    config_path = os.environ.get("FRIGATE_CONFIG", "/config/config.yml")
    last_hb: float | None = None
    last_ev: float | None = None
    last_cam: float | None = None
    last_snap: float | None = None
    cameras: list[dict] = []
    uploaded_clips: set[str] = set()
    last_frigate_yaml: str | None = None
    while True:
        now = time.monotonic()
        try:
            if due(last_hb, now, HEARTBEAT_S):
                post_heartbeat(api, token)
                last_hb = now
            if due(last_ev, now, EVENTS_S):
                for event in poll_frigate_events(frigate):
                    try:
                        push_event_with_clip(
                            api, token, frigate, event, uploaded_clips
                        )
                    except Exception:
                        continue
                last_ev = now
            if due(last_cam, now, CAMERAS_S):
                cameras = fetch_cameras(api, token)
                config_existing = ""
                try:
                    with open(config_path, encoding="utf-8") as handle:
                        config_existing = handle.read()
                except OSError:
                    config_existing = ""
                rendered = merge_cameras_into_config(config_existing, cameras)
                if rendered != last_frigate_yaml:
                    apply_frigate_config(
                        config_path, cameras, frigate_base_url=frigate
                    )
                    last_frigate_yaml = rendered
                last_cam = now
            if due(last_snap, now, SNAPSHOTS_S):
                for camera in cameras:
                    try:
                        name = camera["frigateName"]
                        jpeg = fetch_frigate_snapshot(frigate, name)
                        if not assert_snapshot_allowed(len(jpeg))["ok"]:
                            continue
                        put_snapshot(api, token, name, jpeg)
                    except Exception:
                        continue
                last_snap = now
        except Exception:
            pass
        time.sleep(1)
