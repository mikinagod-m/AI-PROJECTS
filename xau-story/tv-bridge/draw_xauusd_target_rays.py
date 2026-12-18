#!/usr/bin/env python3
"""Draw horizontal rays on live OANDA:XAUUSD for levels price is targeting."""
from __future__ import annotations

import asyncio
import json
import urllib.request

import websockets

LEVELS = [
    {"price": 4449.83, "time": 1786991400, "label": "PDH 4449.8", "color": "#ef5350"},
    {"price": 4436.23, "time": 1787014800, "label": "Asia H / BSL 4436.2", "color": "#ef5350"},
    {"price": 4403.74, "time": 1787038200, "label": "London H 4403.7", "color": "#ff8a65"},
    {"price": 4397.66, "time": 1787032080, "label": "EqH 4397.7", "color": "#ef9a9a"},
    {"price": 4386.19, "time": 1787031000, "label": "Asia L / SSL 4386.2", "color": "#26a69a"},
    {"price": 4343.65, "time": 1786991400, "label": "PDL 4343.7", "color": "#26a69a"},
]

DRAW_JS = r"""
(async (levels) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const out = { drawn: [], removed: 0, errors: [], shape: 'horizontal_ray' };

  const chart = window.TradingViewApi?.chart?.();
  if (!chart) return { ...out, error: 'No TradingViewApi.chart()' };

  const ours = /^(PDH|PDL|Asia H|Asia L|London H|EqH|SSL|BSL|PWH|PWL|PDC|R:|S:)/;

  try {
    for (const s of chart.getAllShapes?.() || []) {
      try {
        const sh = chart.getShapeById?.(s.id);
        const txt = String((sh?.getProperties?.() || {}).text || '');
        if (ours.test(txt)) {
          chart.removeEntity?.(s.id);
          out.removed += 1;
        }
      } catch (_) {}
    }
  } catch (e) {
    out.errors.push('cleanup: ' + e.message);
  }

  for (const lvl of levels) {
    try {
      const id = await chart.createMultipointShape(
        [{ time: lvl.time, price: lvl.price }],
        {
          shape: 'horizontal_ray',
          text: lvl.label,
          overrides: {
            linecolor: lvl.color,
            textcolor: lvl.color,
            linewidth: 2,
            linestyle: 0,
            showLabel: true,
            showPrice: true,
            horzLabelsAlign: 'left',
            vertLabelsAlign: 'middle',
            fontsize: 12,
            bold: true,
          },
        }
      );
      out.drawn.push({ id: String(id), price: lvl.price, label: lvl.label });
    } catch (e) {
      out.errors.push(lvl.label + ': ' + e.message);
    }
    await sleep(80);
  }

  if (!out.drawn.length) {
    out.shape = 'horizontal_line_fallback';
    for (const lvl of levels) {
      try {
        const id = await chart.createMultipointShape(
          [{ time: lvl.time, price: lvl.price }],
          {
            shape: 'horizontal_line',
            text: lvl.label,
            overrides: {
              linecolor: lvl.color,
              textcolor: lvl.color,
              linewidth: 2,
              linestyle: 0,
              showLabel: true,
              showPrice: true,
              horzLabelsAlign: 'center',
              vertLabelsAlign: 'middle',
              fontsize: 12,
              bold: true,
            },
          }
        );
        out.drawn.push({ id: String(id), price: lvl.price, label: lvl.label });
      } catch (e) {
        out.errors.push('hline ' + lvl.label + ': ' + e.message);
      }
      await sleep(80);
    }
  }

  out.symbol = chart.symbol?.();
  out.res = chart.resolution?.();
  return out;
})
"""


def chart_ws_url() -> str:
    targets = json.loads(urllib.request.urlopen("http://localhost:9222/json/list").read())
    chart_target = next(
        (t for t in targets if "tradingview.com/chart" in (t.get("url") or "")),
        None,
    )
    if not chart_target:
        raise SystemExit("No TradingView chart on port 9222")
    return chart_target["webSocketDebuggerUrl"]


async def main() -> None:
    ws_url = chart_ws_url()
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
        await asyncio.sleep(0.8)
        draw_resp = await send(
            "Runtime.evaluate",
            {
                "expression": f"({DRAW_JS})({json.dumps(LEVELS)})",
                "returnByValue": True,
                "awaitPromise": True,
            },
        )
        val = draw_resp.get("result", {}).get("result", {}).get("value")
        print(json.dumps(val, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
