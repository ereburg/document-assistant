import "server-only";

import http from "node:http";
import https from "node:https";
import { lookup } from "node:dns/promises";
import { Readable } from "node:stream";

const blockedHosts = new Set(["metadata.google.internal", "metadata.google.internal."]);

function ipv4(host: string) {
  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return null;
  const parts = match.slice(1).map((part) => Number(part));
  if (parts.some((part) => part > 255)) return null;
  return parts as [number, number, number, number];
}

function hostName(host: string) {
  return host
    .replace(/^\[|\]$/g, "")
    .split("%")[0]
    .toLowerCase();
}

function parseIpv6(host: string) {
  let name = hostName(host);
  if (!name.includes(":")) return null;
  const lastColon = name.lastIndexOf(":");
  const tail = name.slice(lastColon + 1);
  if (tail.includes(".")) {
    const embedded = ipv4(tail);
    if (!embedded) return null;
    const high = ((embedded[0] << 8) | embedded[1]).toString(16);
    const low = ((embedded[2] << 8) | embedded[3]).toString(16);
    name = `${name.slice(0, lastColon)}:${high}:${low}`;
  }
  const halves = name.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tailGroups = halves.length === 2 ? (halves[1] ? halves[1].split(":") : []) : [];
  if (halves.length === 1 && head.length !== 8) return null;
  const missing = 8 - head.length - tailGroups.length;
  if (halves.length === 2 && missing < 1 && !(halves[0] === "" && halves[1] === "")) return null;
  if (halves.length === 2 && missing < 0) return null;
  const groups =
    halves.length === 2
      ? [...head, ...Array.from({ length: Math.max(missing, 0) }, () => "0"), ...tailGroups]
      : head;
  if (groups.length !== 8) return null;
  const numbers = groups.map((group) =>
    /^[0-9a-f]{1,4}$/.test(group) ? Number.parseInt(group, 16) : Number.NaN,
  );
  if (numbers.some((value) => Number.isNaN(value))) return null;
  return numbers;
}

function embeddedIpv4(groups: number[]) {
  const mapped = groups.slice(0, 5).every((value) => value === 0) && groups[5] === 0xffff;
  if (!mapped) return null;
  const value = ((groups[6] << 16) | groups[7]) >>> 0;
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255] as [
    number,
    number,
    number,
    number,
  ];
}

function addressParts(host: string) {
  const name = hostName(host);
  const dotted = ipv4(name);
  if (dotted) return { kind: "ipv4" as const, parts: dotted };
  const groups = parseIpv6(name);
  if (!groups)
    return name.includes(":") || /^\d+$/.test(name) || /^0x[0-9a-f]+$/i.test(name)
      ? { kind: "invalid" as const }
      : { kind: "name" as const };
  const embedded = embeddedIpv4(groups);
  if (embedded) return { kind: "ipv4" as const, parts: embedded };
  return { kind: "ipv6" as const, groups };
}

export function isLoopbackHost(host: string) {
  const name = hostName(host);
  if (name === "localhost") return true;
  const address = addressParts(name);
  if (address.kind === "ipv4") return address.parts[0] === 127;
  if (address.kind === "ipv6")
    return address.groups[7] === 1 && address.groups.slice(0, 7).every((value) => value === 0);
  return false;
}

function isBlockedAddress(host: string) {
  const name = hostName(host);
  if (blockedHosts.has(name) || name === "169.254.169.254") return true;
  const address = addressParts(name);
  if (address.kind === "invalid") return true;
  if (address.kind === "name") return false;
  if (address.kind === "ipv4") {
    const [a, b, c] = address.parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && (b === 168 || (b === 0 && c === 0))) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  const [first] = address.groups;
  if (address.groups.every((value) => value === 0)) return true;
  if ((first & 0xfe00) === 0xfc00) return true;
  if ((first & 0xffc0) === 0xfe80) return true;
  if ((first & 0xff00) === 0xff00) return true;
  return false;
}

function canonicalAddress(host: string) {
  const address = addressParts(host);
  if (address.kind === "ipv4") return address.parts.join(".");
  if (address.kind === "ipv6") return hostName(host);
  return null;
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
  if ((process.env.NODE_ENV === "production" || process.env.CURSOR_APP_ID) && url.protocol !== "https:") {
    throw new Error("На опубликованном демо нужен публичный https-адрес");
  }
  return url;
}

export async function resolvePinnedAddresses(raw: string, allowLoopback: boolean) {
  const url = assertFetchableUrl(raw, allowLoopback);
  const literal = canonicalAddress(url.hostname);
  if (literal) return { url, addresses: [literal] };
  let records: Array<{ address: string }>;
  try {
    records = await lookup(hostName(url.hostname), { all: true, verbatim: true });
  } catch {
    throw new Error("Адрес не удалось разрешить");
  }
  const addresses = records.map((record) => record.address);
  if (addresses.length === 0) throw new Error("Адрес не удалось разрешить");
  for (const address of addresses) {
    if (isLoopbackHost(address)) {
      if (!allowLoopback) throw new Error("Локальный адрес для этого провайдера недоступен");
      continue;
    }
    if (isBlockedAddress(address)) throw new Error("Этот адрес нельзя использовать");
  }
  return { url, addresses };
}

export function pinnedLookup(addresses: readonly string[]) {
  const list = addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 }));
  return (
    hostname: string,
    options: { all?: boolean } | ((error: null, address: string, family: number) => void),
    callback?: (error: null, address: string | typeof list, family?: number) => void,
  ) => {
    if (typeof options === "object" && options.all) {
      callback?.(null, list);
      return;
    }
    const done = typeof options === "function" ? options : callback;
    done?.(null, list[0]?.address ?? hostname, list[0]?.family ?? 4);
  };
}

export function allowProviderLoopback() {
  if (process.env.ALLOW_PROVIDER_LOOPBACK === "true") return true;
  if (process.env.ALLOW_PROVIDER_LOOPBACK === "false") return false;
  if (process.env.NODE_ENV === "production" || process.env.CURSOR_APP_ID) return false;
  return true;
}

async function requestBody(body: BodyInit | null | undefined) {
  if (body == null) return undefined;
  if (typeof body === "string") return Buffer.from(body);
  if (body instanceof Uint8Array) return Buffer.from(body);
  if (body instanceof Blob) return Buffer.from(await body.arrayBuffer());
  if (typeof (body as ReadableStream<Uint8Array>).getReader === "function") {
    const reader = (body as ReadableStream<Uint8Array>).getReader();
    const chunks: Buffer[] = [];
    let total = 0;
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      total += next.value.byteLength;
      if (total > 1_000_000) throw new Error("Слишком большой запрос к провайдеру");
      chunks.push(Buffer.from(next.value));
    }
    return Buffer.concat(chunks);
  }
  return undefined;
}

function pinnedRequest(
  target: URL,
  addresses: readonly string[],
  init: RequestInit | undefined,
  body: Buffer | undefined,
) {
  const lib = target.protocol === "https:" ? https : http;
  const headers = new Headers(init?.headers);
  headers.delete("host");
  headers.set("host", target.host);
  const rawHeaders = Object.fromEntries(headers.entries());
  return new Promise<Response>((resolve, reject) => {
    const request = lib.request(
      {
        protocol: target.protocol,
        hostname: hostName(target.hostname),
        port: target.port || undefined,
        path: `${target.pathname}${target.search}`,
        method: init?.method ?? "GET",
        headers: rawHeaders,
        lookup: pinnedLookup(addresses) as never,
        servername: hostName(target.hostname),
      },
      (response) => {
        const responseHeaders = new Headers();
        for (const [key, value] of Object.entries(response.headers)) {
          if (value === undefined) continue;
          for (const item of Array.isArray(value) ? value : [value]) responseHeaders.append(key, item);
        }
        resolve(
          new Response(Readable.toWeb(response) as ReadableStream, {
            status: response.statusCode ?? 502,
            headers: responseHeaders,
          }),
        );
      },
    );
    const abort = () => request.destroy(new Error("Запрос отменён"));
    init?.signal?.addEventListener("abort", abort, { once: true });
    request.setTimeout(8_000, () => request.destroy(new Error("Не удалось подключиться")));
    request.on("error", reject);
    request.on("close", () => init?.signal?.removeEventListener("abort", abort));
    if (body) request.end(body);
    else request.end();
  });
}

export function guardedFetch(allowLoopback: boolean): typeof fetch {
  return (async (input, init) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const requestInit =
      init ??
      (typeof input === "string" || input instanceof URL
        ? undefined
        : { method: input.method, headers: input.headers, body: input.body });
    const { url, addresses } = await resolvePinnedAddresses(raw, allowLoopback);
    const response = await pinnedRequest(url, addresses, requestInit, await requestBody(requestInit?.body));
    if (response.status >= 300 && response.status < 400)
      throw new Error("Адрес перенаправляет запрос, это не поддерживается");
    return response;
  }) as typeof fetch;
}
