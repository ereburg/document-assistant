import { it, expect } from "bun:test";
import { readdirSync, statSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { scripts } from "../package.json";

for (const file of [
  "README.md",
  "README.en.md",
  "docs/portfolio.md",
  "docs/gallery.md",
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
  const png = readFileSync("public/login/social-preview.png");
  expect(png.toString("ascii", 1, 4)).toBe("PNG");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1280, 640]);
  const video = readFileSync("docs/context.mp4");
  expect(video.toString("ascii", 4, 8)).toBe("ftyp");
  expect(video.indexOf("moov")).toBeGreaterThan(0);
  expect(video.indexOf("moov")).toBeLessThan(video.indexOf("mdat"));
});

it("keeps all desktop and mobile captures discoverable in the gallery", () => {
  const gallery = readFileSync("docs/gallery.md", "utf8");
  const names = readdirSync("docs/screenshots").filter((name) => name.endsWith(".png"));
  for (const required of [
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
