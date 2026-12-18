#!/usr/bin/env python3
from __future__ import annotations

import asyncio
import json
import urllib.request

import websockets

PROBE = r"""
(async () => {
  await new Promise(r => setTimeout(r, 1500));
  const api = window.TradingViewApi;
  const chart = api.chart();
  const replay = api._replayApi;
  const out = {
    replayStatus: chart.replayStatus?.(),
    replayKeys: replay ? Object.keys(replay) : [],
    replayProto: replay ? Object.getOwnPropertyNames(Object.getPrototypeOf(replay)).sort() : [],
  };
  if (replay) {
    for (const k of out.replayProto) {
      try {
        const v = replay[k];
        out['replay_' + k] = typeof v;
      } catch (e) {}
    }
  }
  out.visible = chart.getVisibleBarsRange?.();
  out.symbol = chart.symbol?.();
  out.resolution = chart.resolution?.();
  return out;
})()
"""


async def main() -> None:
    targets = json.loads(urllib.request.urlopen("http://localhost:9222/json/list").read())
    ws_url = next(t["webSocketDebuggerUrl"] for t in targets if "tradingview.com/chart" in (t.get("url") or ""))

    async with websockets.connect(ws_url, max_size=10_000_000) as ws:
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
        resp = await send("Runtime.evaluate", {"expression": PROBE, "returnByValue": True, "awaitPromise": True})
        print(json.dumps(resp.get("result", {}), indent=2)[:12000])


asyncio.run(main())
