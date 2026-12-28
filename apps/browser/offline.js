// The build prepends a content revision and SHA-256 for each local asset.
const scope = self.registration.scope;
const prefix = "context-poc:" + scope + ":";
const cacheName = prefix + version;
const assets = new Map(Object.entries(manifest).map(([name, hash]) => [new URL(name, scope).href, hash]));
async function valid(response, url, advance) {
  if (!response?.ok) return false;
  let body = response;
  // Measure the same stream we verify. Use build sizes even for decoded language packs.
  if (advance && response.body) {
    body = new Response(
      response.body.pipeThrough(
        new TransformStream({
          transform(chunk, controller) {
            advance(chunk.byteLength);
            controller.enqueue(chunk);
          },
        }),
      ),
    );
  }
  const digest = await crypto.subtle.digest("SHA-256", await body.arrayBuffer());
  return assets
    .get(url)
    .includes(Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, "0")).join(""));
}

// Keep the full allowlist for on-demand requests. Cache only the LSTM
// implementation that the installed Tesseract worker will actually import.
async function deviceFiles() {
  const variant = (await self.wasmFeatureDetect.relaxedSimd())
    ? "-relaxedsimd"
    : (await self.wasmFeatureDetect.simd())
      ? "-simd"
      : "";
  const core = "ocr/tesseract-core" + variant + "-lstm.wasm.js";
  if (!assets.has(new URL(core, scope).href)) throw Error("Missing OCR engine");
  return Object.keys(manifest).filter((name) => !name.startsWith("ocr/tesseract-core") || name === core);
}

async function download(cache, url, advance) {
  // A slow connection can take more than 45 s per file. Only abort if the
  // response stalls. Even a fresh HTTP cache entry must match this revision.
  const controller = new AbortController();
  let timer;
  function reset() {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), 45000);
  }
  const track = sizes[url.slice(scope.length)] > 65536;
  let received = 0;
  try {
    for (const mode of ["default", "reload"]) {
      reset();
      // Static hosts canonicalize index.html to the directory URL. Keep the
      // manifest/cache key stable and disallow redirects on the wire.
      const response = await fetch(url === scope + "index.html" ? scope : url, {
        cache: mode,
        priority: advance ? "low" : "auto",
        redirect: "error",
        signal: controller.signal,
      });
      if (!response.ok) break;
      // Do not count the same bytes twice when replacing stale HTTP data.
      let position = 0;
      const progress = (bytes) => {
        reset();
        position += bytes;
        if (position > received) {
          advance?.(position - received);
          received = position;
        }
      };
      if (await valid(response.clone(), url, track ? progress : undefined)) {
        await cache.put(url, response);
        return;
      }
    }
    throw Error("Invalid offline asset");
  } finally {
    clearTimeout(timer);
  }
}

function sameApp(key) {
  return key.startsWith(prefix) && /^[a-f0-9]{16}$/.test(key.slice(prefix.length)) && key !== cacheName;
}

// Finish the small example before starting PDF.js or OCR downloads.
function priority(name) {
  if (name.startsWith("example.")) return 0;
  if (name.startsWith("ocr/")) return 3;
  if (name.startsWith("pdf/") || name.startsWith("assets/pdf")) return 2;
  return 1;
}

async function verify(repair, report, previous) {
  const cache = await caches.open(cacheName);
  const names = await deviceFiles();
  const bytes = names.reduce((sum, name) => sum + sizes[name], 0);
  const urls = names.map((name) => new URL(name, scope).href);
  const missing = [];
  // First identify what actually needs transferring, including on partial repairs.
  for (let i = 0; i < urls.length; i += 6) {
    const group = urls.slice(i, i + 6);
    const checked = await Promise.allSettled(
      group.map(async (url) => {
        if (await valid(await cache.match(url), url)) return true;
        if (!previous) return false;
        const response = await previous.match(url);
        if (!response || !(await valid(response.clone(), url))) return false;
        await cache.put(url, response);
        return true;
      }),
    );
    group.forEach((url, index) => {
      const result = checked[index];
      if (result.status === "rejected") throw result.reason;
      if (!result.value) missing.push(url.slice(scope.length));
    });
  }
  if (!repair || !missing.length) return { missing, bytes };
  missing.sort((a, b) => priority(a) - priority(b));

  const total = missing.reduce((sum, name) => sum + sizes[name], 0);
  const started = Date.now();
  let loaded = 0;
  let pending;
  function notify() {
    clearTimeout(pending);
    pending = undefined;
    report({ loaded, total, started, updated: Date.now() });
  }
  notify();
  // Bound memory on phones and settle all writes before discarding a failed install.
  for (let i = 0; i < missing.length;) {
    const start = i;
    while (i < missing.length && i < start + 6 && priority(missing[i]) === priority(missing[start])) i++;
    const results = await Promise.allSettled(
      missing.slice(start, i).map(async (name) => {
        let remaining = sizes[name];
        function advance(bytes) {
          const delta = Math.min(remaining, bytes);
          remaining -= delta;
          loaded += delta;
          pending ??= setTimeout(notify, 120);
        }
        await download(cache, new URL(name, scope).href, advance);
        if (remaining) advance(remaining);
      }),
    );
    const failure = results.find((result) => result.status === "rejected");
    if (failure) {
      clearTimeout(pending);
      throw failure.reason;
    }
  }
  notify();
  return { missing: [], bytes };
}

// The first page is not controlled yet. Subscribe directly to the installing worker.
const listeners = new Set();
let latest;
async function install() {
  const key = (await caches.keys()).find(sameApp);
  const previous = key && (await caches.open(key));
  await verify(
    true,
    (progress) => {
      latest = progress;
      for (const port of listeners) port.postMessage(progress);
    },
    previous,
  );
}
self.addEventListener("install", (event) => {
  event.waitUntil(
    install()
      .catch(async (error) => {
        if (error.name === "QuotaExceededError") {
          for (const port of listeners) port.postMessage({ quota: true });
        }
        await caches.delete(cacheName);
        throw error;
      })
      .finally(() => {
        for (const port of listeners) port.close();
        listeners.clear();
        latest = undefined;
      }),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Never skipWaiting: the previous shell must retain its assets until its last tab closes.
      for (const key of await caches.keys()) {
        if (sameApp(key)) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("message", (event) => {
  const port = event.ports[0];
  if (port && event.data === "subscribe" && self.serviceWorker.state === "installing") {
    listeners.add(port);
    if (latest) port.postMessage(latest);
    return;
  }
  if (!port || !["verify", "repair"].includes(event.data)) return;
  event.waitUntil(
    verify(event.data === "repair", (progress) => port.postMessage({ progress })).then(
      ({ missing, bytes }) => port.postMessage({ ok: !missing.length, missing, version, bytes }),
      (error) => port.postMessage({ ok: false, quota: error.name === "QuotaExceededError", version }),
    ),
  );
});
async function cached(url) {
  if (!assets.has(url)) return Response.error();
  const cache = await caches.open(cacheName);
  const response = await cache.match(url);
  if (response && (await valid(response.clone(), url))) return response;
  // Recover a missing shell from the same build. No arbitrary request forwarding.
  await download(cache, url);
  return (await cache.match(url)) ?? Response.error();
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || !request.url.startsWith(scope)) return;
  const url = request.mode === "navigate" ? new URL("index.html", scope).href : request.url;
  const name = url.slice(scope.length);
  if (!Object.hasOwn(maps, name)) {
    event.respondWith(cached(url));
    return;
  }
  const [start, end] = maps[name];
  event.respondWith(
    cached(new URL("pdf/cmaps.bin", scope).href).then(async (response) => {
      if (!response.ok) return Response.error();
      return new Response((await response.blob()).slice(start, end, "application/octet-stream"));
    }),
  );
});
