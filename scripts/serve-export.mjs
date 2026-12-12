import { createReadStream, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { resolve, extname, sep } from "node:path";

const root = resolve("out");
const policy = readFileSync(resolve(root, "_headers"), "utf8").match(/^ +Content-Security-Policy: (.+)$/m)?.[1];
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml",
  ".woff2": "font/woff2", ".woff": "font/woff", ".webmanifest": "application/manifest+json", ".json": "application/json", ".txt": "text/plain" };

createServer((req, res) => {
  if (policy) res.setHeader("Content-Security-Policy", policy);
  const pathname = new URL(req.url, "http://localhost").pathname;
  let file = resolve(root, "." + pathname);
  try {
    if (file !== root && !file.startsWith(root + sep)) throw new Error("Invalid path");
    if (statSync(file).isDirectory()) file = resolve(file, "index.html");
    if (!statSync(file).isFile()) throw new Error("File not found");
    res.setHeader("Content-Type", types[extname(file)] ?? "application/octet-stream");
    if (req.method === "HEAD") res.end();
    else createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404, { "Content-Type": "text/html" });
    if (req.method === "HEAD") res.end();
    else createReadStream(resolve(root, "404.html")).on("error", () => res.end()).pipe(res);
  }
}).listen(Number(process.env.PORT ?? 4173), "127.0.0.1");
