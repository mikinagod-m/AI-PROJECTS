#!/usr/bin/env python3
"""Try leaveReplay / stopReplay then selectDate; probe replay DOM."""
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
  const barSnap = () => {{
    const barsObj = chart.getSeries().data().bars();
    const size = barsObj.size();
    const first = barsObj.valueAt(0);
    const last = barsObj.valueAt(size - 1);
    const vis = chart.getVisibleRange?.();
    return {{
      size,
      firstT: first?.[0] ?? null,
      firstC: first?.[4] ?? null,
      lastT: last?.[0] ?? null,
      lastC: last?.[4] ?? null,
      visibleFrom: vis?.from ?? null,
      status: chart.replayStatus?.()?._value ?? null,
    }};
  }};

  const replayDom = [...document.querySelectorAll('[data-name], [class*="replay"], button, input')]
    .filter(el => /replay|bar replay|select date|calendar/i.test(
      (el.getAttribute('data-name')||'') + (el.getAttribute('aria-label')||'') + (el.className||'') + (el.textContent||'')
    ))
    .slice(0, 20)
    .map(el => ({{
      tag: el.tagName,
      dataName: el.getAttribute('data-name'),
      aria: el.getAttribute('aria-label'),
      text: (el.textContent||'').trim().slice(0, 60),
    }}));

  const out = {{ targetSec, sym, start: barSnap(), replayDom }};
  const steps = [];

  async function step(name, fn) {{
    try {{
      await fn();
      await new Promise(r => setTimeout(r, 2500));
      steps.push({{ name, ...barSnap(), ok: true }});
    }} catch (e) {{
      steps.push({{ name, ok: false, error: String(e).slice(0, 180) }});
    }}
  }}

  await step('leaveReplay', async () => {{ replay.leaveReplay?.(true); }});
  await step('selectDate after leave', async () => {{ replay.showReplayToolbar?.(); await replay.selectDate(targetSec); }});
  await step('stopReplay+selectDate', async () => {{ replay.stopReplay?.(); await replay.selectDate(targetSec); }});
  await step('goToRealtime', async () => {{ replay.goToRealtime?.(); }});
  await step('selectDate after realtime', async () => {{ replay.showReplayToolbar?.(); await replay.selectDate(targetSec); }});
  await step('selectFirstAvailableDate', async () => {{ replay.selectFirstAvailableDate?.(); }});

  out.steps = steps;
  out.end = barSnap();
  return out;
}})()
"""


async def main() -> None:
    targets = json.loads(urllib.request.urlopen("http://127.0.0.1:9222/json/list").read())
    ws_url = next(t["webSocketDebuggerUrl"] for t in targets if "tradingview.com/chart" in (t.get("url") or ""))
    async with websockets.connect(ws_url, max_size=20_000_000, open_timeout=15) as ws:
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
        if result.get("exceptionDetails"):
            print("EXCEPTION:", json.dumps(result["exceptionDetails"], indent=2)[:3000])
            return
        print(json.dumps(result.get("result", {}).get("value"), indent=2))


if __name__ == "__main__":
    asyncio.run(main())
