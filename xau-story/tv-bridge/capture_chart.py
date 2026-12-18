#!/usr/bin/env python3
"""Capture TradingView chart screenshot via Chrome DevTools Protocol."""
from __future__ import annotations

import asyncio
import base64
import json
import pathlib
import urllib.request

import websockets

TARGET_ID = "4DF702E4446D1DE902093B822CD8D3F7"
WS_URL = f"ws://localhost:9222/devtools/page/{TARGET_ID}"
OUT = pathlib.Path(__file__).resolve().parent / "chart-screenshot.png"


async def main() -> None:
    async with websockets.connect(WS_URL, max_size=50_000_000) as ws:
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

        await send("Page.enable")
        await send("Runtime.enable")
        await send("Page.bringToFront")
        await asyncio.sleep(1.5)

        shot = await send("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})
        data = shot.get("result", {}).get("data")
        if not data:
            raise SystemExit(f"No screenshot data: {shot}")
        OUT.write_bytes(base64.b64decode(data))
        print(f"Saved {OUT} ({OUT.stat().st_size} bytes)")

        eval_resp = await send("Runtime.evaluate", {"expression": "document.title", "returnByValue": True})
        title = eval_resp.get("result", {}).get("result", {}).get("value", "")
        print(f"Page title: {title}")


if __name__ == "__main__":
    # Also print chart URL from debug target list
    targets = json.loads(urllib.request.urlopen("http://localhost:9222/json/list").read())
    for t in targets:
        if t.get("id") == TARGET_ID:
            print(f"Chart URL: {t.get('url')}")
    asyncio.run(main())
