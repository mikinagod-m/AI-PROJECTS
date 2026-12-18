#!/usr/bin/env python3
from __future__ import annotations

import asyncio
import json
import urllib.request

import websockets

PROBE = r"""
(async () => {
  await new Promise(r => setTimeout(r, 2000));
  const out = {};
  const cwc = window._exposed_chartWidgetCollection;
  out.cwcType = typeof cwc;
  out.cwcKeys = cwc ? Object.keys(cwc).slice(0, 50) : [];
  try { out.chartsLen = cwc?.charts?.()?.length; } catch (e) { out.chartsErr = String(e); }
  try { out.activeChart = !!cwc?.activeChartWidget?.(); } catch (e) { out.activeErr = String(e); }

  const api = window.TradingViewApi;
  out.apiKeys = api ? Object.keys(api) : [];
  if (api?.chart) {
    try {
      const ch = api.chart();
      out.chartKeys = Object.keys(ch).slice(0, 60);
      const proto = Object.getOwnPropertyNames(Object.getPrototypeOf(ch));
      out.chartProto = proto.filter(x => /replay|time|symbol|interval|study|bar|execute|set/i.test(x));
    } catch (e) { out.chartErr = String(e); }
  }

  const inst = window.ChartApiInstance;
  out.hasChartApiInstance = !!inst;
  if (inst) out.instKeys = Object.keys(inst).slice(0, 40);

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
        await send("Page.bringToFront")
        resp = await send(
            "Runtime.evaluate",
            {"expression": PROBE, "returnByValue": True, "awaitPromise": True},
        )
        print(json.dumps(resp.get("result", {}), indent=2)[:8000])


asyncio.run(main())
