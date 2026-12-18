"""Read live TradingView chart context via Chrome DevTools (localhost:9222)."""
from __future__ import annotations

import asyncio
import json
import os
import urllib.error
import urllib.request
from typing import Any

CDP_HOST = os.environ.get("CDP_HOST", "127.0.0.1")
CDP_PORT = int(os.environ.get("CDP_PORT", "9222"))

READ_JS = r"""
(async () => {
  const out = {
    connected: false,
    url: location.href,
    title: document.title,
    symbol: null,
    interval: null,
    studies: [],
    price: {},
    position: null,
    orderPanel: null,
    errors: [],
  };

  try {
    const chart = window.TradingViewApi?.chart?.();
    if (!chart) {
      out.errors.push('TradingViewApi.chart() not available — open chart tab, not homepage');
      return out;
    }
    out.connected = true;
    out.symbol = chart.symbol?.() || null;
    out.interval = chart.resolution?.() || null;

    try {
      const studies = chart.getAllStudies?.() || [];
      out.studies = studies.map(s => ({
        name: s.name || s.metaInfo?.()?.description || '?',
        id: String(s.id || ''),
      }));
    } catch (e) {
      out.errors.push('studies: ' + e.message);
    }

    try {
      const vr = chart.getVisibleRange?.();
      const bar = chart.getSeries?.()?.data?.()?.bars?.()?.last?.();
      out.price = {
        visibleFrom: vr?.from ?? null,
        visibleTo: vr?.to ?? null,
        lastBar: bar ? { time: bar.time, open: bar.open, high: bar.high, low: bar.low, close: bar.close } : null,
      };
    } catch (e) {
      out.errors.push('bars: ' + e.message);
    }

    // Broker position snippet (Tradovate via TV trading panel)
    try {
      const posRows = [...document.querySelectorAll('[class*="position"], [data-name*="position"]')].slice(0, 5);
      const texts = posRows.map(el => (el.textContent || '').trim()).filter(t => t.length > 0 && t.length < 120);
      if (texts.length) out.position = texts;
    } catch (e) {
      out.errors.push('position dom: ' + e.message);
    }

    // Top-of-book from order ticket if visible
    try {
      const nums = [...document.querySelectorAll('button, [role="button"]')]
        .map(el => (el.textContent || '').trim())
        .filter(t => /^[\d,]+\.\d$/.test(t.replace(/,/g, '')))
        .slice(0, 4);
      if (nums.length >= 2) out.orderPanel = { bidAsk: nums };
    } catch (e) {
      out.errors.push('orderPanel: ' + e.message);
    }

    return out;
  } catch (e) {
    out.errors.push('fatal: ' + e.message);
    return out;
  }
})()
"""


def _list_targets() -> list[dict[str, Any]]:
    url = f"http://{CDP_HOST}:{CDP_PORT}/json/list"
    with urllib.request.urlopen(url, timeout=3) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _pick_chart_target(targets: list[dict[str, Any]]) -> dict[str, Any] | None:
    for t in targets:
        u = t.get("url") or ""
        if "tradingview.com/chart" in u:
            return t
    return None


async def _eval_on_chart(ws_url: str, expression: str) -> Any:
    import websockets

    async with websockets.connect(ws_url, max_size=10_000_000, open_timeout=5) as ws:
        msg_id = 1

        async def send(method: str, params: dict | None = None) -> dict:
            nonlocal msg_id
            payload: dict = {"id": msg_id, "method": method}
            if params:
                payload["params"] = params
            await ws.send(json.dumps(payload))
            cur = msg_id
            msg_id += 1
            while True:
                resp = json.loads(await ws.recv())
                if resp.get("id") == cur:
                    return resp

        await send("Runtime.enable")
        await send("Page.enable")
        await send("Page.bringToFront")
        resp = await send(
            "Runtime.evaluate",
            {"expression": expression, "returnByValue": True, "awaitPromise": True},
        )
        result = resp.get("result", {})
        if result.get("exceptionDetails"):
            raise RuntimeError(json.dumps(result["exceptionDetails"])[:500])
        return result.get("result", {}).get("value")


def read_live_chart() -> dict[str, Any]:
    """Sync entry — returns chart context or setup instructions."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return _read_live_chart_impl()
    import concurrent.futures

    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(_read_live_chart_impl).result()


def _read_live_chart_impl() -> dict[str, Any]:
    try:
        targets = _list_targets()
    except urllib.error.URLError as exc:
        return {
            "connected": False,
            "error": f"Chrome CDP not reachable at {CDP_HOST}:{CDP_PORT}",
            "hint": exc.reason if hasattr(exc, "reason") else str(exc),
            "setup": _cdp_setup_steps(),
        }

    target = _pick_chart_target(targets)
    if not target:
        return {
            "connected": False,
            "error": "No tradingview.com/chart tab in Chrome debug session",
            "debug_targets": [t.get("url", "")[:80] for t in targets[:8]],
            "setup": _cdp_setup_steps(),
        }

    ws_url = target["webSocketDebuggerUrl"]
    try:
        data = asyncio.run(_eval_on_chart(ws_url, READ_JS))
    except Exception as exc:
        return {
            "connected": False,
            "error": f"CDP evaluate failed: {exc}",
            "chart_url": target.get("url"),
            "setup": _cdp_setup_steps(),
        }

    if not isinstance(data, dict):
        return {"connected": False, "error": "Unexpected CDP response", "raw": data}

    data["chart_url"] = target.get("url")
    data["cdp"] = f"{CDP_HOST}:{CDP_PORT}"
    mgc = _filter_mgc_studies(data.get("studies") or [])
    if mgc:
        data["mgc_stack"] = mgc
    return data


def _filter_mgc_studies(studies: list[dict]) -> list[str]:
    keys = ("S3-v7-mgc", "XAU-VMH-v1-mgc", "Mom-VMH-mgc", "S3-v7", "XAU-VMH", "Mom-VMH")
    found = []
    for s in studies:
        name = s.get("name") or ""
        if any(k in name for k in keys):
            found.append(name)
    return found


def _cdp_setup_steps() -> list[str]:
    return [
        "Close all Chrome windows",
        'Start Chrome: chrome.exe --remote-debugging-port=9222 --user-data-dir="%LOCALAPPDATA%\\Chrome-TV-Debug"',
        "Log into TradingView + connect Tradovate in that Chrome window",
        "Open COMEX:MGC1! 3m with S3-v7-mgc, XAU-VMH-v1-mgc, Mom-VMH-mgc loaded",
        "Keep that chart tab focused at least once so TradingViewApi initializes",
    ]


def _fetch_bars_js(from_ts: int | None, to_ts: int | None) -> str:
    lo = "null" if from_ts is None else str(int(from_ts))
    hi = "null" if to_ts is None else str(int(to_ts))
    return f"""
(async () => {{
  try {{
    await new Promise(r => setTimeout(r, 400));
    const chart = window.TradingViewApi?.chart?.();
    if (!chart) return {{ connected: false, error: "TradingViewApi.chart() unavailable" }};

    const barsObj = chart.getSeries().data().bars();
    if (!barsObj || typeof barsObj.size !== "function") {{
      return {{ connected: true, error: "getSeries().data().bars() unavailable", symbol: chart.symbol?.() }};
    }}

    const fromTs = {lo};
    const toTs = {hi};
    const size = barsObj.size();
    const bars = [];
    for (let i = 0; i < size; i++) {{
      const b = barsObj.valueAt(i);
      if (!b || b.length < 5) continue;
      const t = b[0];
      if (fromTs !== null && t < fromTs) continue;
      if (toTs !== null && t > toTs) continue;
      bars.push({{ t, o: b[1], h: b[2], l: b[3], c: b[4] }});
    }}

    let replay = null;
    try {{
      const rs = chart.replayStatus?.();
      replay = rs?._value ?? null;
    }} catch (e) {{ replay = String(e); }}

    const vr = chart.getVisibleRange?.();
    return {{
      connected: true,
      symbol: chart.symbol?.(),
      interval: chart.resolution?.(),
      replay,
      visible: vr,
      loadedBars: size,
      barCount: bars.length,
      fromTs,
      toTs,
      bars,
    }};
  }} catch (e) {{
    return {{ connected: false, error: String(e), stack: e.stack?.slice(0, 400) }};
  }}
}})()
"""


S3_DASHBOARD_JS = r"""
(() => {
  const chart = window.TradingViewApi?.chart?.();
  if (!chart) return { connected: false, error: "no chart" };

  const studies = chart.getAllStudies?.() || [];
  const s3Meta = studies.find(s => /S3-v7-mgc/i.test(s.name || '')) || null;
  const studyProbe = { found: !!s3Meta, name: s3Meta?.name || null, id: s3Meta?.id || null };

  if (s3Meta && typeof chart.getStudyById === 'function') {
    try {
      const api = chart.getStudyById(s3Meta.id);
      const keys = api ? Object.getOwnPropertyNames(Object.getPrototypeOf(api)).filter(k => typeof api[k] === 'function').slice(0, 20) : [];
      studyProbe.apiMethods = keys;
      if (api && typeof api.isVisible === 'function') studyProbe.visible = api.isVisible();
    } catch (e) {
      studyProbe.studyErr = String(e).slice(0, 120);
    }
  }

  const text = document.body.innerText || '';
  const lines = text.split('\n').map(s => s.trim()).filter(Boolean);
  const statusRows = lines.filter(l =>
    /^(PHASE|Bias|Status|Signal|MACD|ADX|Aroon|CM-v1|Early|Anticipation|Market|Control|Regime|TL |Trend)/i.test(l) ||
    /(?:★|⭐)?\s*(A\+|A |B )?(BUY|SELL|WAIT|PROBE|TURN)/i.test(l) ||
    (l.includes('|') && /PHASE|Bias|Signal|WAIT|BUY|SELL|PROBE|CHoCH|TREND|RANG/i.test(l))
  ).slice(0, 50);

  const buySell = [...new Set(lines.filter(l =>
    /(?:★|⭐)?\s*(A\+|A |B )?(BUY|SELL)[^\n]{0,90}/i.test(l) && l.length < 120
  ))].slice(0, 20);

  const barsObj = chart.getSeries?.()?.data?.()?.bars?.();
  const n = barsObj?.size?.() ?? 0;
  const last = n ? barsObj.valueAt(n - 1) : null;

  return {
    connected: true,
    symbol: chart.symbol?.() || null,
    interval: chart.resolution?.() || null,
    replay: chart.replayStatus?.()?._value ?? null,
    visible: chart.getVisibleRange?.() || null,
    lastBar: last ? { t: last[0], o: last[1], h: last[2], l: last[3], c: last[4] } : null,
    s3Study: studyProbe,
    statusRows,
    buySellLabels: buySell,
  };
})()
"""


def read_s3_dashboard() -> dict[str, Any]:
    """Read S3 status rows + study metadata from open TV chart via CDP."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return _read_s3_dashboard_impl()
    import concurrent.futures

    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(_read_s3_dashboard_impl).result()


def _read_s3_dashboard_impl() -> dict[str, Any]:
    try:
        targets = _list_targets()
    except urllib.error.URLError as exc:
        return {"connected": False, "error": f"CDP unreachable: {exc}"}

    target = _pick_chart_target(targets)
    if not target:
        return {"connected": False, "error": "No tradingview.com/chart tab"}

    ws_url = target["webSocketDebuggerUrl"]
    try:
        data = asyncio.run(_eval_on_chart(ws_url, S3_DASHBOARD_JS))
    except Exception as exc:
        return {"connected": False, "error": str(exc)}

    if not isinstance(data, dict):
        return {"connected": False, "error": "Unexpected response", "raw": data}

    data["chart_url"] = target.get("url")
    return data


def fetch_chart_bars(from_ts: int | None = None, to_ts: int | None = None) -> dict[str, Any]:
    """Read OHLC bars from the open TV chart via CDP (in-memory series cache).

    For Bar Replay navigation use pull_tv_cdp.py — replay.selectDate expects
    milliseconds (unix seconds * 1000); setVisibleRange is blocked in replay.
    """
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return _fetch_chart_bars_impl(from_ts, to_ts)
    import concurrent.futures

    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(_fetch_chart_bars_impl, from_ts, to_ts).result()


def _fetch_chart_bars_impl(from_ts: int | None, to_ts: int | None) -> dict[str, Any]:
    try:
        targets = _list_targets()
    except urllib.error.URLError as exc:
        return {
            "connected": False,
            "error": f"Chrome CDP not reachable at {CDP_HOST}:{CDP_PORT}",
            "hint": str(exc),
            "setup": _cdp_setup_steps(),
        }

    target = _pick_chart_target(targets)
    if not target:
        return {
            "connected": False,
            "error": "No tradingview.com/chart tab in Chrome debug session",
            "setup": _cdp_setup_steps(),
        }

    ws_url = target["webSocketDebuggerUrl"]
    try:
        data = asyncio.run(_eval_on_chart(ws_url, _fetch_bars_js(from_ts, to_ts)))
    except Exception as exc:
        return {"connected": False, "error": f"CDP evaluate failed: {exc}"}

    if not isinstance(data, dict):
        return {"connected": False, "error": "Unexpected CDP response", "raw": data}

    data["chart_url"] = target.get("url")
    data["cdp"] = f"{CDP_HOST}:{CDP_PORT}"
    return data
