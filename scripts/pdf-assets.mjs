import { cp, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const root = dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json"));
const out = "public/pdfjs";
await mkdir(out, { recursive: true });
for (const name of ["cmaps", "standard_fonts", "wasm", "iccs", "LICENSE", "build/pdf.worker.min.mjs"]) {
  await cp(join(root, name), join(out, name), { recursive: true });
}
