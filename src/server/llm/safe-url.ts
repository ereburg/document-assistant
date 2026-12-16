import { lookup } from "node:dns/promises";

const blockedHosts = new Set(["metadata.google.internal", "metadata.google.internal."]);

function ipv4(host: string) {
  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return null;
  const parts = match.slice(1).map((part) => Number(part));
  if (parts.some((part) => part > 255)) return null;
  return parts as [number, number, number, number];
}

function hostName(host: string) {
  return host.replace(/^\[|\]$/g, "").toLowerCase();
}

function mappedIpv4(name: string) {
  const match = name.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  return match ? ipv4(match[1]) : null;
}

export function isLoopbackHost(host: string) {
  const name = hostName(host);
  if (name === "localhost" || name === "::1") return true;
  const parts = ipv4(name) ?? mappedIpv4(name);
  return Boolean(parts && parts[0] === 127);
}

function isBlockedAddress(host: string) {
  const name = hostName(host);
  if (blockedHosts.has(name) || name === "169.254.169.254") return true;
  if (/^\d+$/.test(name) || /^0x[0-9a-f]+$/i.test(name)) return true;
  if (name.includes(":")) {
    if (name.startsWith("fc") || name.startsWith("fd")) return true;
    if (/^fe[89ab]/i.test(name)) return true;
  }
  const parts = ipv4(name) ?? mappedIpv4(name);
  if (!parts) return false;
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && (b === 168 || (b === 0 && c === 0))) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

export function assertFetchableUrl(raw: string, allowLoopback: boolean) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Некорректный адрес");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Нужен адрес http или https");
  if (url.username || url.password) throw new Error("Адрес не должен содержать логин или пароль");
  const host = url.hostname;
  if (isLoopbackHost(host)) {
    if (!allowLoopback) throw new Error("Локальный адрес для этого провайдера недоступен");
    return url;
  }
  if (isBlockedAddress(host)) throw new Error("Этот адрес нельзя использовать");
  return url;
}

export async function assertResolvedUrl(raw: string, allowLoopback: boolean) {
  const url = assertFetchableUrl(raw, allowLoopback);
  const host = hostName(url.hostname);
  if (isLoopbackHost(host) || ipv4(host) || mappedIpv4(host)) return url;
  let records: Array<{ address: string }>;
  try {
    records = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error("Адрес не удалось разрешить");
  }
  if (records.length === 0) throw new Error("Адрес не удалось разрешить");
  for (const record of records) {
    if (isLoopbackHost(record.address)) {
      if (!allowLoopback) throw new Error("Локальный адрес для этого провайдера недоступен");
      continue;
    }
    if (isBlockedAddress(record.address)) throw new Error("Этот адрес нельзя использовать");
  }
  return url;
}

export function allowProviderLoopback() {
  if (process.env.ALLOW_PROVIDER_LOOPBACK === "true") return true;
  if (process.env.ALLOW_PROVIDER_LOOPBACK === "false") return false;
  return !process.env.CURSOR_APP_ID;
}

export function guardedFetch(allowLoopback: boolean): typeof fetch {
  return async (input, init) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    await assertResolvedUrl(raw, allowLoopback);
    const response = await fetch(input, { ...init, redirect: "manual" });
    if (response.status >= 300 && response.status < 400) {
      throw new Error("Адрес перенаправляет запрос, это не поддерживается");
    }
    return response;
  };
}
