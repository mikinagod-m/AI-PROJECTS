#!/usr/bin/env python3
"""Probe replay navigation APIs and attempt Jul 7 2026 jump."""
from __future__ import annotations

import asyncio
import json
import urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo

import websockets

ET = ZoneInfo("America/New_York")
TARGET = int(datetime(2026, 7, 7, 8, 0, tzinfo=ET).timestamp())


def probe_js(target_sec: int, wait_ms: int) -> str:
    return f"""
(async () => {{
  const targetSec = {target_sec};
  const waitMs = {wait_ms};
  const api = window.TradingViewApi;
  const chart = api.chart();
  const replay = api._replayApi;
  const out = {{
    targetSec,
    targetEt: new Date(targetSec * 1000).toISOString(),
    replayStatus: chart.replayStatus?.()?._value ?? chart.replayStatus?.(),
    symbol: chart.symbol?.(),
    interval: chart.resolution?.(),
    visibleBefore: chart.getVisibleRange?.(),
    replayProto: replay ? Object.getOwnPropertyNames(Object.getPrototypeOf(replay)).sort() : [],
  }};

  if (replay) {{
    for (const k of out.replayProto) {{
      if (typeof replay[k] !== 'function') continue;
      out['fn_' + k] = replay[k].length;
    }}
  }}

  // Try navigation methods in order
  const attempts = [];
  async function tryCall(name, fn) {{
    try {{
      const r = await fn();
      attempts.push({{ name, ok: true, result: typeof r === 'object' ? JSON.stringify(r).slice(0, 200) : r }});
    }} catch (e) {{
      attempts.push({{ name, ok: false, error: String(e).slice(0, 200) }});
    }}
  }}

  if (replay) {{
    replay.showReplayToolbar?.();
    await tryCall('selectDate(targetSec)', () => replay.selectDate(targetSec));
    await tryCall('selectDate(targetSec, true)', () => replay.selectDate(targetSec, true));
    await tryCall('selectDate(Date)', () => replay.selectDate(new Date(targetSec * 1000)));
    await tryCall('goToDate', () => replay.goToDate?.(targetSec));
    await tryCall('goToTime', () => replay.goToTime?.(targetSec));
    await tryCall('setStartDate', () => replay.setStartDate?.(targetSec));
    await tryCall('seek', () => replay.seek?.(targetSec));
    await tryCall('reset+selectDate', async () => {{ replay.reset?.(); return replay.selectDate(targetSec); }});
  }}

  await new Promise(r => setTimeout(r, waitMs));

  const barsObj = chart.getSeries().data().bars();
  const size = barsObj?.size?.() ?? 0;
  const bars = [];
  for (let i = 0; i < size; i++) {{
    const b = barsObj.valueAt(i);
    if (!b || b.length < 5) continue;
    bars.push({{ t: b[0], c: b[4] }});
  }}

  out.attempts = attempts;
  out.replayAfter = chart.replayStatus?.()?._value ?? null;
  out.visibleAfter = chart.getVisibleRange?.();
  out.loadedBars = size;
  out.firstBar = bars[0] || null;
  out.lastBar = bars[bars.length - 1] || null;
  out.barsNearTarget = bars.filter(b => Math.abs(b.t - targetSec) < 6 * 3600).slice(0, 5);
  return out;
}})()
"""


async def main() -> None:
    targets = json.loads(urllib.request.urlopen("http://127.0.0.1:9222/json/list", timeout=5).read())
    target = next((t for t in targets if "tradingview.com/chart" in (t.get("url") or "")), None)
    if not target:
        print("No chart tab")
        return
    ws_url = target["webSocketDebuggerUrl"]

    async with websockets.connect(ws_url, max_size=20_000_000, open_timeout=8) as ws:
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
        await send("Page.bringToFront")
        resp = await send(
            "Runtime.evaluate",
            {"expression": probe_js(TARGET, 5000), "returnByValue": True, "awaitPromise": True},
        )
        result = resp.get("result", {})
        if result.get("exceptionDetails"):
            print("EXCEPTION:", json.dumps(result["exceptionDetails"], indent=2)[:2000])
        val = result.get("result", {}).get("value")
        print(json.dumps(val, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
