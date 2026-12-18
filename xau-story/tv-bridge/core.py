"""Shared state + TradingView webhook parsing for tv-bridge."""
from __future__ import annotations

import json
import os
import threading
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent
STATE_DIR = ROOT / "state"
STATE_FILE = STATE_DIR / "latest.json"
HISTORY_FILE = STATE_DIR / "history.jsonl"
WEBHOOK_PATH = os.environ.get("WEBHOOK_PATH", "/webhook")

_lock = threading.Lock()
_latest: dict[str, Any] | None = None
_history: deque[dict[str, Any]] = deque(maxlen=500)


def ensure_state_dir() -> None:
    STATE_DIR.mkdir(parents=True, exist_ok=True)


def _loads_json_maybe_pine(text: str) -> dict[str, Any] | None:
    try:
        data = json.loads(text)
        return data if isinstance(data, dict) else {"raw": data}
    except json.JSONDecodeError:
        pass
    if "miracle_desk" not in text:
        return None
    try:
        from json_repair import repair_json

        repaired = repair_json(text)
        data = json.loads(repaired) if isinstance(repaired, str) else repaired
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def parse_tradingview_body(body: str) -> dict[str, Any]:
    body = body.strip()
    if not body:
        return {"raw": "", "parse_error": "empty body"}

    try:
        wrapper = json.loads(body)
        if isinstance(wrapper, dict):
            inner = wrapper.get("text") or wrapper.get("message") or wrapper.get("payload")
            if isinstance(inner, str):
                parsed = _loads_json_maybe_pine(inner)
                if parsed is not None:
                    return parsed
                return {"raw": inner, "wrapper": wrapper}
            if inner is not None:
                return inner if isinstance(inner, dict) else {"raw": inner, "wrapper": wrapper}
            return wrapper
    except json.JSONDecodeError:
        pass

    parsed = _loads_json_maybe_pine(body)
    if parsed is not None:
        return parsed
    return {"raw": body}


def _desk_st_string(desk: dict[str, Any]) -> str:
    parts: list[str] = []
    h7 = desk.get("h7") or {}
    if h7.get("action"):
        parts.append(str(h7.get("action"))[:80])
    tsm = desk.get("tsm") or {}
    if tsm.get("decision"):
        parts.append(f"TSM {tsm.get('decision')}")
    rng = desk.get("range") or {}
    if rng.get("clock"):
        parts.append(f"Range {rng.get('clock')} {rng.get('osc', '')}")
    smc = desk.get("smc") or {}
    if smc.get("decision"):
        parts.append(f"SMC {smc.get('decision')}")
    elif smc.get("turn"):
        parts.append(f"SMC {smc.get('turn')}")
    return " · ".join(parts) if parts else "miracle_desk"


def merge_miracle_desk(incoming: dict[str, Any], previous: dict[str, Any] | None) -> dict[str, Any]:
    """Merge per-layer Pine webhook payloads into one desk document."""
    prev = previous or {}
    desk: dict[str, Any] = dict(prev.get("desk") or {})
    layer = incoming.get("layer")
    if layer == "7h" and isinstance(incoming.get("h7"), dict):
        desk["h7"] = incoming["h7"]
    elif layer == "tsm" and isinstance(incoming.get("tsm"), dict):
        desk["tsm"] = incoming["tsm"]
    elif layer == "range" and isinstance(incoming.get("range"), dict):
        desk["range"] = incoming["range"]
    elif layer == "smc" and isinstance(incoming.get("smc"), dict):
        desk["smc"] = incoming["smc"]

    layers: dict[str, Any] = dict(prev.get("layers") or {})
    if layer:
        layers[layer] = incoming.get("t") or incoming.get("bridge_received_at")

    sym = incoming.get("sym") or prev.get("sym")
    interval = incoming.get("interval") or prev.get("interval")
    close = incoming.get("c", prev.get("c"))

    merged: dict[str, Any] = {
        "kind": "miracle_desk",
        "sym": sym,
        "interval": interval,
        "c": close,
        "desk": desk,
        "layers": layers,
        "stStr": _desk_st_string(desk),
    }
    return merged


def _should_ignore_for_desk_state(payload: dict[str, Any], previous: dict[str, Any] | None) -> bool:
    if not previous or previous.get("kind") != "miracle_desk":
        return False
    if payload.get("kind") == "miracle_desk":
        return False
    # FVG tap text alerts, legacy U10 blobs without desk kind, etc.
    if payload.get("parse_error"):
        return True
    if "raw" in payload and "sym" not in payload and "desk" not in payload:
        return True
    return False


def save_state(payload: dict[str, Any]) -> dict[str, Any]:
    global _latest
    ensure_state_dir()
    received_at = datetime.now(timezone.utc).isoformat()

    with _lock:
        previous = _latest
        if previous is None and STATE_FILE.exists():
            try:
                previous = json.loads(STATE_FILE.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                previous = None

        if payload.get("kind") == "miracle_desk":
            merged = merge_miracle_desk({**payload, "bridge_received_at": received_at}, previous)
            enriched = {**merged, "bridge_received_at": received_at}
        elif _should_ignore_for_desk_state(payload, previous):
            history_row = {**payload, "bridge_received_at": received_at, "ignored_for_state": True}
            _history.append(history_row)
            with HISTORY_FILE.open("a", encoding="utf-8") as fh:
                fh.write(json.dumps(history_row) + "\n")
            return dict(previous) if previous else payload
        else:
            enriched = {**payload, "bridge_received_at": received_at}

        _latest = enriched
        _history.append(enriched)
        STATE_FILE.write_text(json.dumps(enriched, indent=2), encoding="utf-8")
        with HISTORY_FILE.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(enriched) + "\n")
    return enriched


def enrich_state(data: dict[str, Any]) -> dict[str, Any]:
    out = dict(data)
    age_sec = None
    if "bridge_received_at" in out:
        received = datetime.fromisoformat(out["bridge_received_at"])
        age_sec = round((datetime.now(timezone.utc) - received).total_seconds(), 1)
    if out.get("kind") == "miracle_desk" and out.get("desk"):
        out["connected"] = age_sec is not None and age_sec < 900
    else:
        out["connected"] = age_sec is not None and age_sec < 600
    out["age_seconds"] = age_sec
    out["source"] = os.environ.get("XAU_BRIDGE_URL") or "local"
    return out


def load_state() -> dict[str, Any] | None:
    global _latest
    with _lock:
        if _latest is not None:
            return dict(_latest)
    if STATE_FILE.exists():
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    return None


def load_history(limit: int = 20) -> list[dict[str, Any]]:
    with _lock:
        if _history:
            return list(_history)[-limit:]
    if not HISTORY_FILE.exists():
        return []
    lines = HISTORY_FILE.read_text(encoding="utf-8").strip().splitlines()
    return [json.loads(line) for line in lines[-limit:]]


def webhook_secret() -> str | None:
    secret = os.environ.get("WEBHOOK_SECRET", "").strip()
    return secret or None


def check_webhook_auth(headers: Any, path: str = "") -> bool:
    secret = webhook_secret()
    if not secret:
        return True
    qs = parse_qs(urlparse(path).query)
    query_secret = (qs.get("secret") or [None])[0]
    if query_secret == secret:
        return True
    auth = headers.get("Authorization", "")
    if auth == f"Bearer {secret}":
        return True
    if headers.get("X-Webhook-Secret") == secret:
        return True
    return False
