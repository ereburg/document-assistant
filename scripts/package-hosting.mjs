// Inputs are fresh static builds. Neither the Next.js output nor public/ belongs in a release.
import { containsPrivateData } from "./static-privacy.mjs";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const root = ".cache/hosting";
rmSync(root, { force: true, recursive: true });
for (const name of ["web", "storybook"]) {
  const source = name === "web" ? ".cache/browser" : ".cache/storybook";
  const target = join(root, name);
  // Only the bundled examples may be included in the static release.
  const examples = new Map([
    ["example.pdf", "results.pdf"],
    ["receipt.pdf", "receipt.pdf"],
    ["september.pdf", "september.pdf"],
    ["october.pdf", "october.pdf"],
    ["rental.pdf", "rental.pdf"],
  ]);
  const sums = [];
  let size = 0;
  let largest = 0;
  function add(file, bytes) {
    if (containsPrivateData(bytes)) throw Error("Private data in " + file);
    if (!bytes.length || bytes.length > 25 * 1024 ** 2) throw Error("Invalid asset size: " + file);
    const path = join(target, "site", file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes, { flag: "wx" });
    sums.push(createHash("sha256").update(bytes).digest("hex") + "  site/" + file);
    size += bytes.length;
    largest = Math.max(bytes.length, largest);
  }
  function visit(folder) {
    for (const entry of readdirSync(join(source, folder), { withFileTypes: true })) {
      const file = folder + entry.name;
      if (entry.name.startsWith(".") || entry.isSymbolicLink() || /[\r\n\\]/.test(file))
        throw Error("Unexpected entry: " + file);
      if (entry.isDirectory()) {
        visit(file + "/");
        continue;
      }
      if (
        !entry.isFile() ||
        !/\.(?:html|css|m?js|woff2|json|svg|png|pdf|webp|webmanifest|wasm|bin|bcmap|pfb|ttf|icc|traineddata\.gz)$|\/LICENSE(?:_\w+)?$/.test(
          file,
        )
      )
        throw Error("Unexpected file: " + file);
      if (name === "web" && file.startsWith("assets/") && !/-[\w-]{8}\.\w+$/.test(file))
        throw Error("Immutable file has no version: " + file);
      const data = readFileSync(join(source, file));
      if (file.endsWith(".pdf")) {
        const demo = examples.get(file);
        if (name !== "web" || !demo || !data.equals(readFileSync(join("eval/demo", demo))))
          throw Error("Unexpected PDF: " + file);
      }
      add(file, data);
    }
  }
  visit("");
  add("_headers", readFileSync("hosting/" + name + ".headers"));
  add(
    "404.html",
    Buffer.from('<!doctype html><meta charset="utf-8"><title>404</title><a href="/">На главную</a>'),
  );
  writeFileSync(join(target, "SHA256SUMS"), sums.sort().join("\n") + "\n");
  console.log({ name, files: sums.length, bytes: size, largest });
}
