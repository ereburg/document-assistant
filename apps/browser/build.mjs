import { gunzipSync } from "node:zlib";
import sharp from "sharp";
import { build } from "vite";
import { cp, readFile, writeFile, readdir, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";

const root = resolve(import.meta.dirname, "../..");
const outDir = resolve(root, ".cache/browser");
await build({
  root: import.meta.dirname,
  configFile: false,
  envDir: false,
  publicDir: false,
  base: "./",
  css: { postcss: root },
  build: {
    outDir,
    emptyOutDir: true,
    target: "es2023",
    rolldownOptions: {
      onLog(level, log, handler) {
        if (log.code === "MODULE_LEVEL_DIRECTIVE" && log.message.includes('"use client"')) return;
        handler(level, log);
      },
      output: { codeSplitting: { groups: [{ name: "pdf", test: /node_modules\/pdfjs-dist/ }] } },
    },
  },
});
const copy = (from, to) => cp(resolve(root, "node_modules", from), outDir + "/" + to, { recursive: true });
for (const part of ["build/pdf.worker.min.mjs", "cmaps", "iccs", "standard_fonts", "wasm", "LICENSE"])
  await copy("pdfjs-dist/" + part, "pdf/" + part);
await copy("tesseract.js/dist/worker.min.js", "ocr/worker.min.js");
for (const file of await readdir(resolve(root, "node_modules/tesseract.js-core"))) {
  if (file.endsWith("-lstm.wasm.js")) await copy("tesseract.js-core/" + file, "ocr/" + file);
}
for (const lang of ["rus", "eng"]) {
  const name = lang + ".traineddata.gz";
  await copy("@tesseract.js-data/" + lang + "/4.0.0_best_int/" + name, "ocr/" + name);
}
await cp(resolve(root, "src/app/icon.svg"), outDir + "/logo.svg");
const pdf = await readFile(resolve(root, "eval/demo/results.pdf"));
const scan = JSON.parse(await readFile(resolve(root, "eval/demo/results.json"), "utf8"));
if (createHash("sha256").update(pdf).digest("hex") !== scan.sha256) throw Error("Stale demo OCR");
await writeFile(outDir + "/example.pdf", pdf);
await writeFile(outDir + "/example.json", JSON.stringify(scan));
const icons = [];
for (const pixels of [192, 512]) {
  const src = "icon-" + pixels + ".png";
  await sharp(outDir + "/logo.svg")
    .resize(pixels, pixels)
    .png()
    .toFile(outDir + "/" + src);
  icons.push({ src, sizes: pixels + "x" + pixels, type: "image/png" });
}
await writeFile(
  outDir + "/app.webmanifest",
  JSON.stringify({
    name: "Контекст · Поиск по документам",
    short_name: "Контекст",
    lang: "ru",
    id: "./",
    start_url: "./",
    scope: "./",
    display: "standalone",
    theme_color: "#163a26",
    background_color: "#ffffff",
    icons,
  }),
);
const files = {};
const digest = (contents) => createHash("sha256").update(contents).digest("hex");
const hash = createHash("sha256");
let bytes = 0;
for (const name of (await readdir(outDir, { recursive: true })).sort()) {
  const path = resolve(outDir, name);
  if (!(await stat(path)).isFile()) continue;
  const contents = await readFile(path);
  if (
    /\.(?:js|mjs|css|html|json)$/.test(name) &&
    /context-build-only-secret-marker|OPENROUTER_API_KEY|DATABASE_URL|openrouter\.ai/i.test(
      contents.toString(),
    )
  ) {
    throw new Error("Server configuration in browser asset: " + name);
  }
  hash.update(name).update(contents);
  bytes += contents.length;
  files[name.replaceAll("\\", "/")] = name.endsWith(".traineddata.gz")
    ? [digest(contents), digest(gunzipSync(contents))]
    : [digest(contents)];
}
const metadata = JSON.stringify({ bytes });
await writeFile(outDir + "/resources.json", metadata);
files["resources.json"] = [digest(metadata)];
hash.update(metadata);
const worker = await readFile(resolve(import.meta.dirname, "offline.js"), "utf8");
const revision = hash.update(worker).digest("hex").slice(0, 16);
await writeFile(
  outDir + "/sw.js",
  "const version=" + JSON.stringify(revision) + ", manifest=" + JSON.stringify(files) + ";\n" + worker,
);
console.log("Offline assets", Object.keys(files).length, bytes, "bytes");
