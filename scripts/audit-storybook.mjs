import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = ".cache/storybook";
const required = new Set(["index.html", "iframe.html", "index.json"]);
const privateData = [
  /context-build-only-secret-marker|OPENROUTER_API_KEY|BETTER_AUTH_SECRET|DATABASE_URL/,
  /\bsk-(?:or-v1-|proj-)?[a-zA-Z0-9_-]{20,}|\bgh[pousr]_[a-zA-Z0-9]{30,}/,
  /-----BEGIN [\w ]*PRIVATE KEY-----|postgres(?:ql)?:\/\/[^\s/]+@/i,
  /sourceMappingURL=data:|\/Users\/[^/]+\/|\/home\/runner\/work\//,
];
let count = 0;
function inspect(dir) {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.name.startsWith(".") || entry.isSymbolicLink()) throw Error("Hidden file or symlink: " + file);
    if (entry.isDirectory()) {
      inspect(file);
      continue;
    }
    if (!entry.isFile() || file === "project.json" || !/[.](?:html|css|js|json|woff2|svg|png)$/.test(file))
      throw Error("Unexpected catalog file: " + file);
    const contents = readFileSync(join(root, file));
    if (!contents.length || privateData.some((rule) => rule.test(contents.toString("utf8"))))
      throw Error("Empty or sensitive catalog file: " + file);
    required.delete(file);
    count++;
  }
}
inspect("");
if (required.size) throw Error("Missing catalog files: " + [...required].join(", "));
console.log("Checked " + count + " static Storybook files");
