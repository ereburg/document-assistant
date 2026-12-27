import { cp } from "node:fs/promises";
for (const dir of ["public", ".next/static"]) {
  await cp(dir, ".next/standalone/" + dir, { recursive: true });
}
process.env.HOSTNAME = "127.0.0.1";
process.env.PORT = "3187";
await import("../.next/standalone/server.js");
