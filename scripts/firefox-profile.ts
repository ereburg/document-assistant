import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

// On macOS, headless Firefox can exit before it opens Playwright's temporary
// profile if the user's Library has no Firefox profile directories.
export function firefoxLaunchOptions(suite: "browser" | "smoke") {
  if (process.platform !== "darwin") return {};
  const home = resolve(".cache", suite + "-home");
  for (const root of ["Application Support", "Caches"])
    mkdirSync(resolve(home, "Library", root, "Firefox", "Profiles"), { recursive: true });
  return { env: { ...process.env, CFFIXED_USER_HOME: home } as Record<string, string> };
}
