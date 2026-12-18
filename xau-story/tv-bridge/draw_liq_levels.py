#!/usr/bin/env python3
"""Draw 4 liquidity horizontal rays on the open TradingView chart (CDP :9222)."""
from __future__ import annotations

import argparse
import asyncio
import json
import time
import urllib.request
from pathlib import Path

import pandas as pd
import websockets

import draw_key_levels as dk

DATA = Path(__file__).resolve().parents[1] / "my-research" / "data" / "mgc_3m_databento.parquet"


def wait_chart_tab(timeout: float = 60) -> tuple[str, str]:
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            targets = json.loads(urllib.request.urlopen("http://127.0.0.1:9222/json/list", timeout=3).read())
            for t in targets:
                url = t.get("url") or ""
                if "tradingview.com/chart" in url:
                    return t["webSocketDebuggerUrl"], url
        except OSError:
            pass
        time.sleep(1)
    raise SystemExit(
        "No TradingView chart tab on CDP :9222.\n"
        "1) Quit TradingView fully\n"
        "2) Run: /Applications/TradingView.app/Contents/MacOS/TradingView --remote-debugging-port=9222\n"
        "3) Open your MGC/XAU chart and retry"
    )


def compute_levels() -> tuple[float, list[dict]]:
    df = pd.read_parquet(DATA)
    df["time"] = pd.to_datetime(df["time"], utc=True)
    recent = df.sort_values("time").tail(5000)
    price = float(recent.iloc[-1]["close"])
    lookback = 5
    h, l = recent["high"].values, recent["low"].values
    highs, lows = [], []
    for i in range(lookback, len(recent) - lookback):
        if h[i] == h[i - lookback : i + lookback + 1].max():
            highs.append(float(h[i]))
        if l[i] == l[i - lookback : i + lookback + 1].min():
            lows.append(float(l[i]))

    def dedupe(levels: list[float], tol: float = 1.5) -> list[float]:
        out: list[float] = []
        for x in sorted(levels, reverse=True):
            if not out or abs(x - out[-1]) > tol:
                out.append(x)
        return out

    above = sorted(x for x in dedupe(highs) if x > price + 0.5)
    below = sorted((x for x in dedupe(sorted(lows)) if x < price - 0.5), reverse=True)
    pdh = float(recent.tail(480)["high"].max())
    pdl = float(recent.tail(480)["low"].min())

    if not above or not below:
        raise SystemExit("Could not derive swing liquidity levels from dataset")

    levels = [
        {"price": round(pdh, 2), "label": "LIQ: 24h High", "color": "#ef5350"},
        {"price": round(above[0], 2), "label": "LIQ: BSL (swing high)", "color": "#ef5350"},
        {"price": round(below[0], 2), "label": "LIQ: SSL (swing low)", "color": "#26a69a"},
        {"price": round(pdl, 2), "label": "LIQ: 24h Low", "color": "#26a69a"},
    ]
    return price, levels


async def draw_levels(levels: list[dict], wait_sec: float = 60) -> dict:
    ws_url, url = wait_chart_tab(wait_sec)
    print(f"Chart: {url}")
    async with websockets.connect(ws_url, max_size=50_000_000) as ws:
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
        await send("Page.enable")
        await send("Page.bringToFront")
        await asyncio.sleep(1.5)
        draw_resp = await send(
            "Runtime.evaluate",
            {
                "expression": f"({dk.DRAW_JS})({json.dumps(levels)})",
                "returnByValue": True,
                "awaitPromise": True,
            },
        )
        val = draw_resp.get("result", {}).get("result", {}).get("value") or {}
        if val.get("error"):
            raise SystemExit(val["error"])
        return val


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wait", type=float, default=60, help="Seconds to wait for chart tab")
    args = parser.parse_args()

    price, levels = compute_levels()
    print(f"Dataset ref price: {price:.2f} (last 3m bar in parquet)")
    for lv in levels:
        print(f"  {lv['label']}: {lv['price']}")

    result = asyncio.run(draw_levels(levels, args.wait))
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
