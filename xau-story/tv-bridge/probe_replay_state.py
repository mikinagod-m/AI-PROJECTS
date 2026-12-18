#!/usr/bin/env python3
from __future__ import annotations

import asyncio
import json
import urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo

import websockets

ET = ZoneInfo("America/New_York")
TARGET = int(datetime(2026, 7, 7, 8, 0, tzinfo=ET).timestamp())

JS = f"""
(async () => {{
  const targetSec = {TARGET};
  const replay = window.TradingViewApi._replayApi;
  const chart = window.TradingViewApi.chart();
  const sym = chart.symbol?.();
  const snap = () => {{
    let selected = null;
    try {{ selected = replay.getReplaySelectedDate?.(); }} catch (e) {{ selected = 'err:' + e.message; }}
    let depth = null;
    try {{ depth = replay.getReplayDepth?.(sym); }} catch (e) {{ depth = 'err:' + e.message; }}
    const vis = chart.getVisibleRange?.();
    return {{
      selected: selected == null ? null : Number(selected),
      depth: depth == null ? null : Number(depth),
      ready: !!replay.isReadyToPlay?.(),
      started: !!replay.isReplayStarted?.(),
      visibleFrom: vis?.from ?? null,
      visibleTo: vis?.to ?? null,
      status: chart.replayStatus?.()?._value ?? null,
    }};
  }};
  const out = {{ targetSec, sym, before: snap() }};
  replay.showReplayToolbar?.();
  await replay.selectDate(targetSec);
  await new Promise(r => setTimeout(r, 3000));
  out.afterSelect = snap();
  for (let i = 0; i < 8; i++) {{
    try {{ replay.doStep?.(); }} catch (e) {{ out.stepErr = String(e); }}
    await new Promise(r => setTimeout(r, 400));
  }}
  out.afterSteps = snap();
  const barsObj = chart.getSeries().data().bars();
  const size = barsObj.size();
  const first = barsObj.valueAt(0);
  const last = barsObj.valueAt(size - 1);
  out.bars = {{
    size,
    first: first ? {{ t: first[0], c: first[4] }} : null,
    last: last ? {{ t: last[0], c: last[4] }} : null,
  }};
  return out;
}})()
"""


async def main() -> None:
    targets = json.loads(urllib.request.urlopen("http://127.0.0.1:9222/json/list").read())
    ws_url = next(t["webSocketDebuggerUrl"] for t in targets if "tradingview.com/chart" in (t.get("url") or ""))
    async with websockets.connect(ws_url, max_size=20_000_000) as ws:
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
        resp = await send("Runtime.evaluate", {"expression": JS, "returnByValue": True, "awaitPromise": True})
        result = resp.get("result", {})
        if result.get("exceptionDetails"):
            print("EXCEPTION:", json.dumps(result["exceptionDetails"], indent=2)[:3000])
            return
        val = result.get("result", {}).get("value")
        print(json.dumps(val, indent=2, default=str))


if __name__ == "__main__":
    asyncio.run(main())
