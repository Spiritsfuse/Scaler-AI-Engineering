/**
 * Usage: node tools/evidence/render.mjs <assignment-dir>
 *
 * Reads <assignment-dir>/evidence/live-run.json (written by that assignment's scripts/live-run.mjs from REAL
 * requests against the running server) and produces:
 *   - evidence/screenshots/NN-<name>.png   one image per request/response pair (request on the left, response on the right)
 *   - evidence/postman_collection.json     the same requests, importable into Postman
 *
 * The images are renders of captured data, not Postman window grabs; the README of each assignment says so.
 */
import fs from "node:fs";
import path from "node:path";
import { launchBrowser } from "./browser.mjs";

const dir = path.resolve(process.argv[2] ?? ".");
const captureFile = path.join(dir, "evidence", "live-run.json");
const capture = JSON.parse(fs.readFileSync(captureFile, "utf8"));
const shotsDir = path.join(dir, "evidence", "screenshots");
fs.mkdirSync(shotsDir, { recursive: true });

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const pretty = (v) => (typeof v === "string" ? v : JSON.stringify(v, null, 2));
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

function card(item) {
  const ok = item.response.status < 400;
  const req = item.request;
  return `<!doctype html><meta charset="utf-8"><style>
  body{font:13px/1.45 Consolas,Menlo,monospace;margin:0;background:#1e1e1e;color:#ddd;padding:18px;width:1240px}
  h1{font:600 16px Segoe UI,Arial;margin:0 0 4px;color:#fff} .sub{font:12px Segoe UI,Arial;color:#9aa;margin-bottom:12px}
  .row{display:flex;gap:14px} .col{flex:1;min-width:0;background:#252526;border:1px solid #3c3c3c;border-radius:6px;padding:10px 12px}
  .col h2{font:600 12px Segoe UI,Arial;text-transform:uppercase;letter-spacing:.06em;color:#9cdcfe;margin:0 0 8px}
  pre{margin:0;white-space:pre-wrap;word-break:break-word}
  .m{color:#c586c0;font-weight:700}.u{color:#ce9178}
  .st{display:inline-block;padding:1px 8px;border-radius:10px;font-weight:700;color:#fff;background:${ok ? "#2e7d32" : "#b71c1c"}}
  .note{margin-top:10px;font:12px Segoe UI,Arial;color:#9aa}
  </style>
  <h1>${esc(item.n)}. ${esc(item.name)}</h1>
  <div class="sub">Expected: ${esc(item.expect ?? "-")} &nbsp;|&nbsp; captured from the running server ${esc(capture.capturedAt ?? "")}</div>
  <div class="row">
   <div class="col"><h2>Request</h2><pre><span class="m">${esc(req.method)}</span> <span class="u">${esc(req.url)}</span>${
     req.body === undefined ? "" : "\nContent-Type: application/json\n\n" + esc(pretty(req.body))}</pre></div>
   <div class="col"><h2>Response</h2><pre><span class="st">${item.response.status}</span> &nbsp;${item.response.ms} ms${
     item.response.body === undefined || item.response.body === "" ? "\n\n(empty body)" : "\n\n" + esc(pretty(item.response.body))}</pre></div>
  </div>
  ${item.note ? `<div class="note">${esc(item.note)}</div>` : ""}`;
}

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1280, height: 400 } });
for (const item of capture.items) {
  await page.setContent(card(item));
  const file = path.join(shotsDir, `${String(item.n).padStart(2, "0")}-${slug(item.name)}.png`);
  await page.screenshot({ path: file, fullPage: true });
  console.log("wrote", path.relative(dir, file));
}
await browser.close();

const collection = {
  info: {
    name: capture.title ?? path.basename(dir),
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  item: capture.items.map((it) => {
    const u = new URL(it.request.url);
    return {
      name: `${it.n}. ${it.name}`,
      request: {
        method: it.request.method,
        header: it.request.body === undefined ? [] : [{ key: "Content-Type", value: "application/json" }],
        ...(it.request.body === undefined ? {} : { body: { mode: "raw", raw: pretty(it.request.body), options: { raw: { language: "json" } } } }),
        url: { raw: it.request.url, protocol: u.protocol.replace(":", ""), host: [u.hostname], port: u.port, path: u.pathname.split("/").filter(Boolean) },
      },
    };
  }),
};
fs.writeFileSync(path.join(dir, "evidence", "postman_collection.json"), JSON.stringify(collection, null, 2) + "\n");
console.log("wrote evidence/postman_collection.json");
