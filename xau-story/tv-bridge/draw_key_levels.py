#!/usr/bin/env python3
"""Draw 4 labeled S/R horizontal rays — labels centered and scroll-responsive."""
from __future__ import annotations

import asyncio
import base64
import json
import urllib.request
from pathlib import Path

import websockets

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "chart-screenshot.png"

LEVELS = [
    {"price": 4117.80, "label": "R: TDH", "color": "#ef5350"},
    {"price": 4129.47, "label": "R: 15m BB", "color": "#ef5350"},
    {"price": 4110.00, "label": "S: 4110", "color": "#26a69a"},
    {"price": 4084.66, "label": "S: 1H EMA20", "color": "#26a69a"},
]

DRAW_JS = r"""
(async (levels) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const out = { drawn: [], removed: 0, errors: [], responsive: true };

  const chart = window.TradingViewApi?.chart?.();
  if (!chart) return { ...out, error: 'No TradingViewApi.chart()' };

  const oldRe = /^(PDH|TDH|TDO|Fib50|\$4150|Fib618|\+1ATR|1H EMA20|PDL|S1|1H S\.Lo|3M S\.Lo|-1ATR|TDL|S2|R:|S:|PROBE|CENTER|MOVE_TEST)/;
  const staleRe = /session (high|low)|Bull OB|local high|liq floor|fade rally|sell the rip|immediate support/i;

  const midTime = () => {
    const vr = chart.getVisibleRange?.();
    if (!vr) return Math.floor(Date.now() / 1000);
    return Math.floor((vr.from + vr.to) / 2);
  };

  const reposition = (entries) => {
    const t = midTime();
    for (const e of entries) {
      try {
        const sh = chart.getShapeById?.(e.id);
        sh?.setPoints?.([{ time: t, price: e.price }]);
      } catch (_) {}
    }
  };

  // tear down prior manager
  if (window.__klLevelManager) {
    try {
      window.__klLevelManager.unsub?.();
    } catch (_) {}
    for (const e of window.__klLevelManager.entries || []) {
      try { chart.removeEntity?.(e.id); } catch (_) {}
    }
  }

  // remove stray agent lines
  try {
    for (const s of chart.getAllShapes?.() || []) {
      try {
        const sh = chart.getShapeById?.(s.id);
        const txt = String((sh?.getProperties?.() || {}).text || '');
        if (oldRe.test(txt) || staleRe.test(txt)) {
          chart.removeEntity?.(s.id);
          out.removed += 1;
        }
      } catch (_) {}
    }
  } catch (e) {
    out.errors.push('cleanup: ' + e.message);
  }

  const entries = [];
  const t0 = midTime();

  for (const lvl of levels) {
    try {
      const id = await chart.createMultipointShape(
        [{ time: t0, price: lvl.price }],
        {
          shape: 'horizontal_line',
          text: lvl.label,
          overrides: {
            linecolor: lvl.color,
            textcolor: lvl.color,
            linewidth: 2,
            linestyle: 0,
            showLabel: true,
            showPrice: false,
            horzLabelsAlign: 'center',
            vertLabelsAlign: 'middle',
            fontsize: 12,
            bold: true,
          },
        }
      );
      const entry = { id: String(id), price: lvl.price, label: lvl.label };
      entries.push(entry);
      out.drawn.push(entry);
    } catch (e) {
      out.errors.push(`${lvl.label}: ${e.message}`);
    }
    await sleep(60);
  }

  let rangeSub = null;
  const onRange = () => reposition(entries);
  try {
    rangeSub = chart.onVisibleRangeChanged?.();
    rangeSub?.subscribe?.(null, onRange);
  } catch (e) {
    out.errors.push('subscribe: ' + e.message);
    out.responsive = false;
  }

  window.__klLevelManager = {
    entries,
    onRange,
    unsub: () => {
      try { rangeSub?.unsubscribe?.(null, onRange); } catch (_) {}
    },
    reposition: () => reposition(entries),
  };

  out.midTime = t0;
  return out;
})
"""


def chart_ws_url() -> tuple[str, str]:
    targets = json.loads(urllib.request.urlopen("http://localhost:9222/json/list").read())
    chart_target = next(
        (t for t in targets if "tradingview.com/chart" in (t.get("url") or "")),
        None,
    )
    if not chart_target:
        raise SystemExit("No TradingView chart on port 9222. Run launch-tradingview-debug.ps1")
    return chart_target["webSocketDebuggerUrl"], chart_target["url"]


async def main() -> None:
    ws_url, url = chart_ws_url()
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
        await asyncio.sleep(1.0)

        draw_resp = await send(
            "Runtime.evaluate",
            {"expression": f"({DRAW_JS})({json.dumps(LEVELS)})", "returnByValue": True, "awaitPromise": True},
        )
        val = draw_resp.get("result", {}).get("result", {}).get("value")
        print(json.dumps(val, indent=2))

        shot = await send("Page.captureScreenshot", {"format": "png"})
        data = shot.get("result", {}).get("data")
        if data:
            OUT.write_bytes(base64.b64decode(data))
            print(f"Screenshot: {OUT}")


if __name__ == "__main__":
    asyncio.run(main())
