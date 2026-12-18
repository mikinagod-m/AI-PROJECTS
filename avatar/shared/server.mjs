import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { handleApi } from "./api.mjs";
import { projectRoot } from "./env.mjs";

const port = Number(process.env.PORT || 5173);
const host = process.env.HOST?.trim() || "127.0.0.1";
const dist = path.join(projectRoot, "dist");
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
};

function serveStatic(req, res) {
  const url = new URL(req.url || "/", "http://localhost");
  const requested = url.pathname === "/" ? "/index.html" : url.pathname;
  const file = path.normalize(path.join(dist, requested));
  if (!file.startsWith(dist)) {
    res.statusCode = 403;
    res.end("Forbidden.");
    return;
  }
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.statusCode = 404;
    res.end("Not found. Run pnpm build first, or use pnpm dev.");
    return;
  }
  res.statusCode = 200;
  res.setHeader("Content-Type", types[path.extname(file)] || "application/octet-stream");
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const pathName = (req.url || "/").split("?")[0];
  if (pathName.startsWith("/api/")) {
    await handleApi(req, res);
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.statusCode = 405;
    res.end("Method not allowed.");
    return;
  }
  serveStatic(req, res);
});

server.listen(port, host, () => {
  console.log(`avatar listening on http://${host}:${port}`);
});
