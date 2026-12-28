import { it, expect } from "bun:test";
import { readdirSync, statSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { scripts } from "../package.json";

for (const file of [
  "README.md",
  "README.en.md",
  "docs/portfolio.md",
  "docs/github-card.md",
  "docs/hosting.md",
  "apps/browser/README.md",
  "eval/browser-acceptance.md",
  "eval/browser-speed.md",
  "eval/browser-search.md",
  "docs/gallery.md",
  "docs/decisions.md",
  "docs/ui-performance.md",
]) {
  it("keeps local links and Bun commands valid in " + file, () => {
    const text = readFileSync(file, "utf8");
    for (const [, target] of text.matchAll(/\]\(([^)]+)\)/g)) {
      if (target.startsWith("http")) continue;
      const [relative, anchor] = target.split("#");
      const path = relative ? resolve(dirname(file), relative) : file;
      expect(statSync(path).size, target).toBeGreaterThan(0);
      if (anchor && path.endsWith(".md")) {
        const headings = [...readFileSync(path, "utf8").matchAll(/^#+ (.+)$/gm)].map(([, heading]) =>
          heading
            .toLowerCase()
            .replace(/[^\p{L}\p{N} _-]/gu, "")
            .replaceAll(" ", "-"),
        );
        expect(headings, target).toContain(anchor);
      }
    }
    for (const [, command] of text.matchAll(/bun run ([\w:-]+)/g)) {
      expect(Object.hasOwn(scripts, command), command).toBe(true);
    }
  });
}

for (const [cover, movie] of [
  ["public/login/social-preview.png", "docs/context.mp4"],
  ["docs/web-preview.png", "docs/web.mp4"],
] as const) {
  it("checks social preview dimensions and fast start for " + movie, () => {
    const png = readFileSync(cover);
    expect(png.toString("ascii", 1, 4)).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1280, 640]);
    const video = readFileSync(movie);
    expect(video.toString("ascii", 4, 8)).toBe("ftyp");
    expect(video.indexOf("moov")).toBeGreaterThan(0);
    expect(video.indexOf("moov")).toBeLessThan(video.indexOf("mdat"));
  });
}

it("keeps all desktop and mobile captures discoverable in the gallery", () => {
  const gallery = readFileSync("docs/gallery.md", "utf8");
  const names = readdirSync("docs/screenshots").filter((name) => name.endsWith(".png"));
  for (const required of [
    "web-start-light",
    "web-scan-light",
    "web-answer-light",
    "web-scan-dark",
    "web-overview-light",
    "web-start-dark-mobile",
    "web-scan-dark-mobile",
    "web-answer-dark-mobile",
    "web-examples-dark-mobile",
    "web-receipt-dark-mobile",
    "web-receipt-light-mobile",
    "login",
    "tour-light",
    "quota-light",
    "quota-mobile",
    "modes-light",
    "chat-source-light",
    "chat-source-dark",
    "chat-source-mobile",
  ])
    expect(names).toContain(required + ".png");
  for (const name of names) {
    expect(gallery).toContain("(screenshots/" + name + ")");
    const png = readFileSync("docs/screenshots/" + name);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)], name).toEqual(
      name.endsWith("-mobile.png") ? [390, 844] : [1440, 900],
    );
  }
});
