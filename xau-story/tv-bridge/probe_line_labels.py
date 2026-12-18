#!/usr/bin/env python3
from __future__ import annotations

import asyncio
import json
import urllib.request

import websockets

PROBE = r"""
(async () => {
  const chart = window.TradingViewApi?.chart?.();
  const vr = chart.getVisibleRange();
  const mid1 = Math.floor((vr.from + vr.to) / 2);

  const id = await chart.createMultipointShape(
    [{ time: mid1, price: 4121 }],
    {
      shape: 'horizontal_line',
      text: 'MOVE_TEST',
      overrides: {
        linecolor: '#f0f',
        linewidth: 2,
        showLabel: true,
        horzLabelsAlign: 'center',
        vertLabelsAlign: 'middle',
        showPrice: false,
      },
    }
  );

  const sh = chart.getShapeById(id);
  const mid2 = mid1 + 3600; // shift 1 hour
  sh.setPoints([{ time: mid2, price: 4121 }]);
  await new Promise(r => setTimeout(r, 200));
  const pts = sh.getPoints();

  let subOk = false;
  try {
    chart.onVisibleRangeChanged().subscribe(null, () => { window.__moved = (window.__moved||0)+1; });
    subOk = true;
  } catch (e) { subOk = String(e); }

  return { id: String(id), mid1, mid2, pts, subOk };
})()
"""


async def main() -> None:
    targets = json.loads(urllib.request.urlopen("http://localhost:9222/json/list").read())
    ws_url = next(t["webSocketDebuggerUrl"] for t in targets if "tradingview.com/chart" in (t.get("url") or ""))
    async with websockets.connect(ws_url, max_size=10_000_000) as ws:
        msg_id = 1

        async def send(method, params=None):
            nonlocal msg_id
            payload = {"id": msg_id, "method": method}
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
        resp = await send("Runtime.evaluate", {"expression": PROBE, "returnByValue": True, "awaitPromise": True})
        print(json.dumps(resp.get("result", {}).get("result", {}).get("value"), indent=2))


asyncio.run(main())
