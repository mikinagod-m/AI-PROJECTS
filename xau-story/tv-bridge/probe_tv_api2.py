#!/usr/bin/env python3
from __future__ import annotations

import asyncio
import json
import urllib.request

import websockets

PROBE = r"""
(async () => {
  const cwc = window._exposed_chartWidgetCollection;
  const out = { hasCwc: !!cwc };
  if (!cwc) return out;

  const charts = cwc.charts?.() || [];
  out.chartCount = charts.length;
  const chart = charts[0];
  if (!chart) return out;

  const names = [];
  for (const k of Object.getOwnPropertyNames(Object.getPrototypeOf(chart))) names.push(k);
  for (const k of Object.keys(chart)) names.push(k);
  out.chartMethods = [...new Set(names)].filter(n => /replay|time|bar|symbol|interval|study|data/i.test(n)).sort();

  const model = chart._chartWidget?.model?.() || chart.model?.();
  if (model) {
    const mnames = [];
    for (const k of Object.getOwnPropertyNames(Object.getPrototypeOf(model))) mnames.push(k);
    out.modelMethods = [...new Set(mnames)].filter(n => /replay|time|bar|main/i.test(n)).sort().slice(0, 40);
  }

  const replayApi = chart.replayApi?.() || chart.replay?.() || cwc.replayApi?.();
  out.hasReplayApi = !!replayApi;
  if (replayApi) {
    const rnames = [];
    for (const k of Object.getOwnPropertyNames(Object.getPrototypeOf(replayApi))) rnames.push(k);
    for (const k of Object.keys(replayApi)) rnames.push(k);
    out.replayMethods = [...new Set(rnames)].sort();
  }

  const tva = window.TradingViewApi;
  out.hasTradingViewApi = !!tva;
  if (tva) {
    out.tvaKeys = Object.keys(tva).slice(0, 30);
  }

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
        resp = await send(
            "Runtime.evaluate",
            {"expression": PROBE, "returnByValue": True, "awaitPromise": True},
        )
        val = resp.get("result", {}).get("result", {}).get("value")
        print(json.dumps(val, indent=2))
        if resp.get("result", {}).get("exceptionDetails"):
            print("EXCEPTION:", json.dumps(resp["result"]["exceptionDetails"], indent=2))


asyncio.run(main())
