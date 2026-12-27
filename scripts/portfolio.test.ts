import { it, expect } from "bun:test";
import { statSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { scripts } from "../package.json";

for (const file of [
  "README.md",
  "README.en.md",
  "docs/portfolio.md",
  "docs/decisions.md",
  "docs/ui-performance.md",
]) {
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

it("checks social preview dimensions and the video container", () => {
  const png = readFileSync("docs/social-preview.png");
  expect(png.toString("ascii", 1, 4)).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1280, 640]);
  const video = readFileSync("docs/context.mp4");
  expect(video.toString("ascii", 4, 8)).toBe("ftyp");
  expect(video.indexOf("moov")).toBeGreaterThan(0);
  expect(video.indexOf("moov")).toBeLessThan(video.indexOf("mdat"));
});
