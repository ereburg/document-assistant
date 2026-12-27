import { routes } from "@/shared/config/routes";

export function nextPath(raw: string | null) {
  if (!raw?.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return routes.chat;
  const base = "https://context.example";
  if (!URL.canParse(raw, base)) return routes.chat;
  const url = new URL(raw, base);
  if (url.origin !== base || !/^\/(chat|documents|expenses|profile)(\/|$)/.test(url.pathname))
    return routes.chat;
  return url.pathname + url.search + url.hash;
}

export function authPath(path: typeof routes.login | typeof routes.register, raw: string | null) {
  return raw ? path + "?" + new URLSearchParams({ next: nextPath(raw) }) : path;
}
