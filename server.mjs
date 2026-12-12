import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const assets = new Map([
  ["/", ["index.html", "text/html"]],
  ["/index.html", ["index.html", "text/html"]],
  ["/styles.css", ["styles.css", "text/css"]],
  ["/manifest.webmanifest", ["manifest.webmanifest", "application/manifest+json"]],
  ["/app-icon.svg", ["app-icon.svg", "image/svg+xml"]],
  ["/launch.mp4", ["launch.mp4", "video/mp4"]],
  ...["apple-touch-icon.png", "icon-192.png", "icon-512.png"].map(name => [`/${name}`, [name, "image/png"]]),
  ...["app.mjs", "ledger.mjs", "database.mjs", "config.js"].map(name => [`/${name}`, [name, "text/javascript"]]),
]);
const port = Number(process.env.PORT || 4173);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT 必須是 1 至 65535 的整數。");

const server = createServer(async (request, response) => {
  if (!["GET", "HEAD"].includes(request.method)) {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  const asset = assets.get(request.url.split("?")[0]);
  if (!asset) {
    response.writeHead(404).end("Not found");
    return;
  }
  try {
    const bytes = await readFile(new URL(asset[0], import.meta.url));
    const headers = {
      "Content-Type": asset[1].startsWith("text/") ? `${asset[1]}; charset=utf-8` : asset[1],
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    };
    let body = bytes, status = 200;
    if (asset[1] === "video/mp4") {
      headers["Accept-Ranges"] = "bytes";
      const range = request.method === "GET" && /^bytes=(\d*)-(\d*)$/i.exec(request.headers.range || "");
      if (range && (range[1] || range[2])) {
        const start = range[1] ? Number(range[1]) : Math.max(0, bytes.length - Number(range[2]));
        const end = range[1] && range[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1;
        if (start > end) {
          response.writeHead(416, { ...headers, "Content-Range": `bytes */${bytes.length}` }).end();
          return;
        }
        status = 206;
        body = bytes.subarray(start, end + 1);
        headers["Content-Range"] = `bytes ${start}-${end}/${bytes.length}`;
      }
    }
    response.writeHead(status, { ...headers, "Content-Length": body.length }).end(request.method === "HEAD" ? undefined : body);
  } catch (error) {
    console.error(`讀取 ${asset[0]} 失敗：`, error.message);
    response.writeHead(500).end("Cannot read site file");
  }
});
server.on("error", error => {
  console.error(error.code === "EADDRINUSE" ? `連接埠 ${port} 已被使用，請設定其他 PORT 再啟動。` : error.message);
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () => console.log(`工帳月誌：http://127.0.0.1:${port}`));
