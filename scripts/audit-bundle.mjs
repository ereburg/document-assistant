import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const forbidden = [/openrouter\.ai/i, /OPENROUTER_/, /sk-or-/, /HTTP-Referer/i];
const roots = [
  "src/features",
  "src/widgets",
  "src/entities",
  "src/views",
  "src/shared",
  ".next/static",
];

async function walk(dir, files = []) {
  let entries = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, files);
    else files.push(full);
  }
  return files;
}

const leaks = [];
for (const root of roots) {
  const files = await walk(root);
  for (const file of files) {
    if (!/\.(ts|tsx|js|mjs|css|html|json)$/.test(file)) continue;
    const info = await stat(file);
    if (!info.isFile() || info.size > 5_000_000) continue;
    const text = await readFile(file, "utf8");
    for (const pattern of forbidden) {
      if (pattern.test(text)) leaks.push(`${file} matches ${pattern}`);
    }
  }
}

if (leaks.length > 0) {
  console.error(leaks.join("\n"));
  process.exit(1);
}
console.log("bundle audit passed");
