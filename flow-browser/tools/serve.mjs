// Zero-dependency static server for the Flow Browser shell. Localhost only.
// Fail-closed: malformed URI -> 400 (never crashes), non-GET/HEAD -> 405,
// lexical + realpath containment (symlink escape -> 403), nosniff headers.
import { createServer } from "node:http";
import { readFile, realpath } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const types = { ".html": "text/html", ".mjs": "text/javascript", ".md": "text/markdown", ".json": "application/json" };
const port = Number(process.env.PORT ?? 8765);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`invalid PORT: ${process.env.PORT}`);
  process.exit(2);
}
const HEADERS = { "x-content-type-options": "nosniff", "cache-control": "no-store",
  "referrer-policy": "no-referrer" };

createServer(async (req, res) => {
  const send = (code, body, type = "text/plain") => {
    res.writeHead(code, { ...HEADERS, "content-type": type });
    res.end(req.method === "HEAD" ? undefined : body);
  };
  try {
    if (req.method !== "GET" && req.method !== "HEAD") return send(405, "method not allowed");
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, "http://x").pathname); }
    catch { return send(400, "malformed URI"); }
    if (pathname.includes("\0")) return send(400, "malformed URI");
    const path = normalize(pathname);
    const file = join(root, path === sep || path === "/" ? "index.html" : path);
    if (!file.startsWith(root)) return send(403, "forbidden");
    let real;
    try { real = await realpath(file); } catch { return send(404, "not found"); }
    const realRoot = await realpath(root);
    if (real !== realRoot && !real.startsWith(realRoot + sep)) return send(403, "forbidden");
    try {
      const body = await readFile(real);
      return send(200, body, types[extname(real)] ?? "application/octet-stream");
    } catch { return send(404, "not found"); }
  } catch { return send(500, "server error"); }
}).listen(port, "127.0.0.1", () => console.log(`Flow Browser shell: http://127.0.0.1:${port}/`));
