import { it, expect } from "bun:test";
import { statSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { scripts } from "../package.json";

for (const file of ["README.md", "docs/portfolio.md"]) {
  it("keeps local links and Bun commands valid in " + file, () => {
    const text = readFileSync(file, "utf8");
    for (const [, target] of text.matchAll(/\]\(([^)]+)\)/g)) {
      if (target.startsWith("http") || target.startsWith("#")) continue;
      const path = resolve(dirname(file), target.split("#")[0]);
      expect(statSync(path).size, target).toBeGreaterThan(0);
    }
    for (const [, command] of text.matchAll(/bun run ([\w:-]+)/g)) {
      expect(Object.hasOwn(scripts, command), command).toBe(true);
    }
  });
}
