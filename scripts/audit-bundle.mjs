import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";

const forbidden = [
  /context-build-only-secret-marker/,
  /openrouter\.ai/i,
  /OPENROUTER_/,
  /sk-or-/,
  /HTTP-Referer/i,
];
const internalEndpoint =
  /https?:\/\/(?:api\.openai\.com|llm\.api\.cloud\.yandex\.net|api\.giga\.chat|ngw\.devices\.sberbank\.ru|(?:127\.0\.0\.1|localhost):(?:39117|8000|11434))\b/i;
const roots = [
  "src/features",
  "src/widgets",
  "src/entities",
  "src/views",
  "src/shared",
  "packages",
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

// Include lazy chunks. This is the build footprint, not initial network traffic.
let total = 0;
let largest = 0;
const leaks = [];
for (const root of roots) {
  const files = await walk(root);
  for (const file of files) {
    if (!/\.(ts|tsx|js|mjs|css|html|json|map)$/.test(file)) continue;
    if (root === ".next/static" && /\.(js|mjs|css)$/.test(file)) {
      const contents = await readFile(file);
      if (internalEndpoint.test(contents.toString())) leaks.push(file + " contains a provider endpoint");
      const size = gzipSync(contents).length;
      total += size;
      largest = Math.max(largest, size);
    }
    const info = await stat(file);
    if (!info.isFile() || (root !== ".next/static" && info.size > 5_000_000)) continue;
    const text = await readFile(file, "utf8");
    for (const pattern of forbidden) {
      if (pattern.test(text)) leaks.push(`${file} matches ${pattern}`);
    }
  }
}

// Rendered HTML and React Server Component payloads are also browser-visible.
for (const file of await walk(".next/server/app")) {
  if (!/\.(html|rsc|body)$/.test(file)) continue;
  const text = await readFile(file, "utf8");
  if (text.includes("context-build-only-secret-marker") || text.includes("sk-or-")) {
    leaks.push(file + " contains a server credential marker");
  }
}

if (leaks.length > 0) {
  console.error(leaks.join("\n"));
  process.exit(1);
}
console.log("Static JS and CSS in gzip bytes", { total, largest });
if (!total || total > 660000 || largest > 160000) {
  console.error("Expected a production build within 660000 gzip bytes total and 160000 per file");
  process.exit(1);
}
console.log("bundle audit passed");
