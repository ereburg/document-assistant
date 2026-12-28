// The build prepends a content revision and SHA-256 for each local asset.
const scope = self.registration.scope;
const prefix = "context-poc:" + scope + ":";
const cacheName = prefix + version;
const assets = new Map(Object.entries(manifest).map(([name, hash]) => [new URL(name, scope).href, hash]));
async function valid(response, url) {
  if (!response?.ok) return false;
  const digest = await crypto.subtle.digest("SHA-256", await response.arrayBuffer());
  return assets
    .get(url)
    .includes(Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, "0")).join(""));
}

async function download(cache, url) {
  const response = await fetch(url, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(45000),
  });
  if (!(await valid(response.clone(), url))) throw Error("Invalid offline asset");
  await cache.put(url, response);
}

async function verify(repair) {
  const cache = await caches.open(cacheName);
  const urls = [...assets.keys()];
  const missing = [];
  // Bound concurrent reads on phones. Wait for writes to settle before discarding a failed install.
  for (let i = 0; i < urls.length; i += 6) {
    const results = await Promise.allSettled(
      urls.slice(i, i + 6).map(async (url) => {
        if (await valid(await cache.match(url), url)) return;
        if (!repair) throw Error("Incomplete cache");
        await download(cache, url);
      }),
    );
    results.forEach((result, index) => {
      if (result.status === "rejected") missing.push(urls[i + index].slice(scope.length));
    });
    if (repair && missing.length) throw Error("Offline resources unavailable");
  }
  return missing;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    verify(true).catch(async (error) => {
      await caches.delete(cacheName);
      throw error;
    }),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Never skipWaiting: the previous shell must retain its assets until its last tab closes.
      for (const key of await caches.keys()) {
        const suffix = key.slice(prefix.length);
        if (key.startsWith(prefix) && /^[a-f0-9]{16}$/.test(suffix) && key !== cacheName)
          await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("message", (event) => {
  const port = event.ports[0];
  if (!port || !["verify", "repair"].includes(event.data)) return;
  event.waitUntil(
    verify(event.data === "repair").then(
      (missing) => port.postMessage({ ok: !missing.length, missing, version }),
      () => port.postMessage({ ok: false, version }),
    ),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || !request.url.startsWith(scope)) return;
  const url = request.mode === "navigate" ? new URL("index.html", scope).href : request.url;
  event.respondWith(
    (async () => {
      if (!assets.has(url)) return Response.error();
      const cache = await caches.open(cacheName);
      const response = await cache.match(url);
      if (response && (await valid(response.clone(), url))) return response;
      // Recover a missing shell from the same build. No arbitrary request forwarding.
      await download(cache, url);
      return (await cache.match(url)) ?? Response.error();
    })(),
  );
});
