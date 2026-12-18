#!/usr/bin/env python3
"""Probe TradingView chart page for replay/API hooks via CDP."""
from __future__ import annotations

import asyncio
import json
import urllib.request

import websockets

TARGET_ID = "4DF702E4446D1DE902093B822CD8D3F7"
WS_URL = f"ws://localhost:9222/devtools/page/{TARGET_ID}"

PROBE_JS = r"""
(() => {
  const out = { keys: [], hints: [] };
  for (const k of Object.keys(window)) {
    if (/trading|chart|replay|widget|tv/i.test(k)) out.keys.push(k);
  }
  const w = window.TradingView || window.tv || window.tvjs;
  if (w) out.hints.push('has TradingView global');
  const iframes = [...document.querySelectorAll('iframe')].map(f => ({ src: f.src?.slice(0,120), id: f.id }));
  out.iframes = iframes;
  const replayBtns = [...document.querySelectorAll('[data-name], button, [aria-label]')]
    .filter(el => /replay/i.test((el.getAttribute('data-name')||'') + (el.getAttribute('aria-label')||'') + (el.textContent||'')))
    .slice(0, 20)
    .map(el => ({
      tag: el.tagName,
      dataName: el.getAttribute('data-name'),
      aria: el.getAttribute('aria-label'),
      text: (el.textContent||'').trim().slice(0,80),
    }));
  out.replayBtns = replayBtns;
  return out;
})()
"""


async def main() -> None:
    async with websockets.connect(WS_URL, max_size=10_000_000) as ws:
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
        resp = await send("Runtime.evaluate", {"expression": PROBE_JS, "returnByValue": True})
        val = resp.get("result", {}).get("result", {}).get("value")
        print(json.dumps(val, indent=2))


if __name__ == "__main__":
    targets = json.loads(urllib.request.urlopen("http://localhost:9222/json/list").read())
    for t in targets:
        if "tradingview.com/chart" in (t.get("url") or ""):
            TARGET_ID = t["id"]
            WS_URL = t["webSocketDebuggerUrl"]
            print(f"Using {t['url']}")
            break
    asyncio.run(main())
