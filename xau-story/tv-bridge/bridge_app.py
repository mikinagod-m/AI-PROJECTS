#!/usr/bin/env python3
"""HTTP bridge for Railway (or local): receives TradingView webhooks, serves /state."""
from __future__ import annotations

import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import urlparse

from core import (
    WEBHOOK_PATH,
    check_webhook_auth,
    enrich_state,
    load_history,
    load_state,
    parse_tradingview_body,
    save_state,
)

HOST = os.environ.get("HOST", "0.0.0.0")
PORT = int(os.environ.get("PORT", "8787"))


class BridgeHandler(BaseHTTPRequestHandler):
    def _json(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, indent=2).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _text(self, status: int, text: str) -> None:
        body = text.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/plain")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        path = urlparse(self.path).path.rstrip("/") or "/"

        if path in ("/", "/health"):
            state = load_state()
            self._text(
                200,
                "XAU U10 tv-bridge OK\n\n"
                f"POST U10 JSON to: {WEBHOOK_PATH}?secret=YOUR_SECRET\n"
                f"GET live state: /state\n"
                f"Live data: {'yes' if state else 'waiting for first alert'}\n",
            )
            return

        if path == "/state":
            state = load_state()
            if not state:
                self._json(
                    200,
                    {
                        "connected": False,
                        "error": "No live data yet.",
                        "setup": [
                            "TradingView: 3 alerts → Any alert() → Once per bar close → POST https://YOUR-HOST/webhook?secret=…",
                            "Miracle: TV_BRIDGE_URL=https://YOUR-HOST in avatar/.env (see docs/miracle-railway.md)",
                            "Re-save Pine from xau-story; after one 3m close, refresh /state",
                        ],
                    },
                )
                return
            self._json(200, enrich_state(state))
            return

        if path == "/history":
            entries = load_history(50)
            self._json(200, {"entries": entries, "count": len(entries)})
            return

        self.send_response(404)
        self.end_headers()

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        if path != WEBHOOK_PATH.rstrip("/"):
            self.send_response(404)
            self.end_headers()
            return
        if not check_webhook_auth(self.headers, self.path):
            self._json(401, {"error": "Unauthorized"})
            return
        length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(length).decode("utf-8", errors="replace")
        payload = parse_tradingview_body(body)
        saved = save_state(payload)
        sym = saved.get("sym", "?")
        st = saved.get("stStr", saved.get("st", "?"))
        print(f"[tv-bridge] {sym} state={st} close={saved.get('c', '?')}")
        self._text(200, "ok")

    def log_message(self, fmt: str, *args: Any) -> None:
        print(f"[tv-bridge] {fmt % args}")


def main() -> None:
    server = ThreadingHTTPServer((HOST, PORT), BridgeHandler)
    print(f"[tv-bridge] listening on http://{HOST}:{PORT}{WEBHOOK_PATH}")
    print(f"[tv-bridge] state API: http://{HOST}:{PORT}/state")
    server.serve_forever()


if __name__ == "__main__":
    main()
