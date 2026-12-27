// Local TLS only. Keep the ephemeral certificate and key in memory.
import { execFileSync } from "node:child_process";
import { createServer } from "node:https";
import { mkdir } from "node:fs/promises";
import { request } from "node:http";
if (process.platform === "darwin") {
  for (const root of ["Application Support", "Caches"])
    await mkdir(".cache/smoke-home/Library/" + root + "/Firefox/Profiles", { recursive: true });
}
const pem = execFileSync(
  "openssl",
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    "1",
    "-subj",
    "/CN=127.0.0.1",
    "-keyout",
    "-",
    "-out",
    "-",
  ],
  { stdio: ["ignore", "pipe", "pipe"] },
);
await import("./serve-perf.mjs");
createServer({ key: pem, cert: pem }, (req, res) => {
  const upstream = request(
    {
      hostname: "127.0.0.1",
      port: 3187,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, "x-forwarded-proto": "https" },
    },
    (response) => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (res.headersSent) return res.destroy();
    res.writeHead(502);
    res.end();
  });
  res.on("close", () => upstream.destroy());
  req.pipe(upstream);
}).listen(3188, "127.0.0.1");
