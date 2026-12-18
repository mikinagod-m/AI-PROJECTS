#!/usr/bin/env python3
"""Cursor MCP — live TradingView reads (CDP) + webhook state (U10 / alerts)."""
from __future__ import annotations

import json
import os
import ssl
import threading
import urllib.error
import urllib.request

from mcp.server.fastmcp import FastMCP

from core import (
    WEBHOOK_PATH,
    enrich_state,
    load_history,
    load_state,
)

mcp = FastMCP(
    "xau-tv-bridge",
    instructions=(
        "Live TradingView bridge for MGC stack. "
        "get_tv_live_dashboard reads open chart via Chrome CDP (port 9222). "
        "get_bridge_health checks CDP + local webhook. "
        "Requires Chrome with --remote-debugging-port=9222 and COMEX:MGC1! chart open."
    ),
)

LOCAL_PORT = int(os.environ.get("LOCAL_BRIDGE_PORT", "8787"))
_bridge_started = False
_bridge_lock = threading.Lock()


def _ssl_context() -> ssl.SSLContext:
    try:
        import certifi

        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


def _urlopen(req: urllib.request.Request, timeout: int = 10):
    return urllib.request.urlopen(req, timeout=timeout, context=_ssl_context())


def _bridge_base_url() -> str | None:
    url = os.environ.get("XAU_BRIDGE_URL", "").strip().rstrip("/")
    return url or None


def _fetch_remote_state() -> dict | None:
    base = _bridge_base_url()
    if not base:
        return None
    secret = os.environ.get("WEBHOOK_SECRET", "").strip()
    path = f"{base}/state"
    if secret:
        path += f"?secret={secret}"
    req = urllib.request.Request(path, headers={"Accept": "application/json"})
    with _urlopen(req) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _fetch_remote_history(limit: int) -> dict | None:
    base = _bridge_base_url()
    if not base:
        return None
    req = urllib.request.Request(f"{base}/history", headers={"Accept": "application/json"})
    with _urlopen(req) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        entries = data.get("entries", [])[-limit:]
        return {"entries": entries, "count": len(entries)}


def _no_data_message() -> dict:
    base = _bridge_base_url()
    secret = os.environ.get("WEBHOOK_SECRET", "YOUR_SECRET")
    webhook_hint = (
        f"{base}{WEBHOOK_PATH}?secret={secret}"
        if base
        else f"http://127.0.0.1:{LOCAL_PORT}{WEBHOOK_PATH}?secret={secret}"
    )
    return {
        "connected": False,
        "error": "No webhook state yet.",
        "bridge_url": base or f"http://127.0.0.1:{LOCAL_PORT}",
        "setup": [
            "For live dashboard: run tv-bridge/start-chrome-debug.ps1 and open MGC chart",
            "For alert stream: POST Pine alert JSON to webhook (legacy U10 or custom alerts)",
            f"Webhook URL (local): {webhook_hint}",
        ],
    }


def _start_local_bridge_once() -> None:
    global _bridge_started
    if _bridge_base_url():
        return
    with _bridge_lock:
        if _bridge_started:
            return

        def run() -> None:
            import bridge_app

            bridge_app.main()

        thread = threading.Thread(target=run, name="local-tv-bridge", daemon=True)
        thread.start()
        _bridge_started = True


@mcp.tool()
def get_bridge_health() -> str:
    """Check tv-bridge MCP, local webhook server, and Chrome CDP availability."""
    health: dict = {
        "mcp": "ok",
        "local_webhook": {"port": LOCAL_PORT, "running": False, "has_state": False},
        "remote_bridge": _bridge_base_url() or None,
        "cdp": {"host": os.environ.get("CDP_HOST", "127.0.0.1"), "port": int(os.environ.get("CDP_PORT", "9222"))},
    }

    if not _bridge_base_url():
        _start_local_bridge_once()
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{LOCAL_PORT}/health", timeout=2) as resp:
                health["local_webhook"]["running"] = resp.status == 200
        except urllib.error.URLError:
            health["local_webhook"]["running"] = False

    state = load_state()
    health["local_webhook"]["has_state"] = state is not None
    if state:
        health["local_webhook"]["last_state"] = {
            k: state.get(k) for k in ("sym", "stStr", "c", "bridge_received_at") if k in state
        }

    try:
        from cdp_reader import read_live_chart

        snap = read_live_chart()
        health["cdp"]["connected"] = bool(snap.get("connected"))
        health["cdp"]["symbol"] = snap.get("symbol")
        health["cdp"]["studies"] = snap.get("mgc_stack") or snap.get("studies")
        if not snap.get("connected"):
            health["cdp"]["error"] = snap.get("error")
            health["cdp"]["setup"] = snap.get("setup")
    except Exception as exc:
        health["cdp"]["connected"] = False
        health["cdp"]["error"] = str(exc)

    return json.dumps(health, indent=2)


@mcp.tool()
def get_tv_live_dashboard() -> str:
    """Live TradingView chart read via Chrome CDP — symbol, studies, price, broker DOM hints.

    Requires Chrome started with --remote-debugging-port=9222 (see start-chrome-debug.ps1)
    and an open tradingview.com/chart tab with Tradovate connected.
    """
    try:
        from cdp_reader import read_live_chart

        return json.dumps(read_live_chart(), indent=2)
    except ImportError as exc:
        return json.dumps(
            {
                "connected": False,
                "error": f"cdp_reader import failed: {exc}",
                "fix": "pip install websockets in tv-bridge/.venv",
            },
            indent=2,
        )


@mcp.tool()
def get_u10_chart_state() -> str:
    """Webhook-pushed chart state (legacy U10 remote debug stream or alert JSON)."""
    if _bridge_base_url():
        try:
            data = _fetch_remote_state()
            if data:
                return json.dumps(data, indent=2)
        except urllib.error.URLError as exc:
            return json.dumps(
                {"connected": False, "error": f"Cannot reach remote bridge: {exc}", "bridge_url": _bridge_base_url()},
                indent=2,
            )

    if not _bridge_base_url():
        _start_local_bridge_once()

    state = load_state()
    if not state:
        return json.dumps(_no_data_message(), indent=2)
    return json.dumps(enrich_state(state), indent=2)


@mcp.tool()
def get_tv_chart_bars(from_ts: int | None = None, to_ts: int | None = None) -> str:
    """OHLC bars from open TradingView chart via CDP (in-memory series cache).

    Optional Unix timestamps filter the returned bars (America/New_York bar times).
    During Bar Replay: scrub the chart to the target session first — TV only returns
    bars it has loaded. setVisibleRange is blocked while replay is active.
    """
    try:
        from cdp_reader import fetch_chart_bars

        return json.dumps(fetch_chart_bars(from_ts, to_ts), indent=2)
    except ImportError as exc:
        return json.dumps({"connected": False, "error": f"cdp_reader import failed: {exc}"}, indent=2)


@mcp.tool()
def get_u10_chart_history(limit: int = 20) -> str:
    """Last N webhook state snapshots."""
    if _bridge_base_url():
        try:
            data = _fetch_remote_history(limit)
            if data is not None:
                return json.dumps(data, indent=2)
        except urllib.error.URLError as exc:
            return json.dumps({"error": str(exc), "entries": [], "count": 0}, indent=2)

    entries = load_history(limit)
    return json.dumps({"entries": entries, "count": len(entries)}, indent=2)


if __name__ == "__main__":
    mcp.run()
