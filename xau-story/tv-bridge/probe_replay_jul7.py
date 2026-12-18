#!/usr/bin/env python3
"""After goToRealtime: try setVisibleRange + selectDate variants for Jul 7 2026."""
from __future__ import annotations

import asyncio
import json
import urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo

import websockets

ET = ZoneInfo("America/New_York")
FROM_TS = int(datetime(2026, 7, 7, 8, 0, tzinfo=ET).timestamp())
TO_TS = int(datetime(2026, 7, 7, 10, 0, tzinfo=ET).timestamp())

JS = f"""
(async () => {{
  const fromTs = {FROM_TS};
  const toTs = {TO_TS};
  const replay = window.TradingViewApi._replayApi;
  const chart = window.TradingViewApi.chart();

  const snap = () => {{
    const barsObj = chart.getSeries().data().bars();
    const size = barsObj.size();
    const first = barsObj.valueAt(0);
    const last = barsObj.valueAt(size - 1);
    const vis = chart.getVisibleRange?.();
    const inWin = [];
    for (let i = 0; i < size; i++) {{
      const b = barsObj.valueAt(i);
      if (!b) continue;
      if (b[0] >= fromTs && b[0] <= toTs) inWin.push({{ t: b[0], c: b[4] }});
    }}
    return {{
      status: chart.replayStatus?.()?._value ?? null,
      size,
      firstT: first?.[0] ?? null,
      firstC: first?.[4] ?? null,
      lastT: last?.[0] ?? null,
      lastC: last?.[4] ?? null,
      visibleFrom: vis?.from ?? null,
      visibleTo: vis?.to ?? null,
      inWindow: inWin.length,
      sampleInWindow: inWin.slice(0, 3),
    }};
  }};

  const out = {{ fromTs, toTs, steps: [] }};
  async function step(name, fn) {{
    try {{
      await fn();
      await new Promise(r => setTimeout(r, 3500));
      out.steps.push({{ name, ...snap(), ok: true }});
    }} catch (e) {{
      out.steps.push({{ name, ok: false, error: String(e).slice(0, 220) }});
    }}
  }}

  await step('goToRealtime', async () => replay.goToRealtime?.());
  await step('setVisibleRange live', async () => chart.setVisibleRange?.({{ from: fromTs, to: toTs }}));
  await step('setVisibleRange padded', async () => chart.setVisibleRange?.({{ from: fromTs - 86400, to: toTs + 3600 }}));
  await step('selectDate seconds', async () => {{ replay.showReplayToolbar?.(); await replay.selectDate(fromTs); }});
  await step('selectDate ms', async () => {{ await replay.selectDate(fromTs * 1000); }});
  await step('selectDate ISO', async () => {{ await replay.selectDate('2026-07-07'); }});
  await step('selectDate ms str', async () => {{ await replay.selectDate(String(fromTs * 1000)); }});

  out.final = snap();
  return out;
}})()
"""


async def main() -> None:
    targets = json.loads(urllib.request.urlopen("http://127.0.0.1:9222/json/list").read())
    ws_url = next(t["webSocketDebuggerUrl"] for t in targets if "tradingview.com/chart" in (t.get("url") or ""))
    async with websockets.connect(ws_url, max_size=20_000_000, open_timeout=20) as ws:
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
        resp = await send("Runtime.evaluate", {"expression": JS, "returnByValue": True, "awaitPromise": True})
        result = resp.get("result", {})
        print(json.dumps(result.get("result", {}).get("value"), indent=2))


if __name__ == "__main__":
    asyncio.run(main())
