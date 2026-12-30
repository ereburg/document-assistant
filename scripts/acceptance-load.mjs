// Run only inside the disposable source container in rehearse-restore.sh.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

const origin = "http://localhost:3197";
assert.equal(process.env.BETTER_AUTH_URL, origin);
const timings = new Map();
async function timed(label, operation) {
  const start = performance.now();
  const result = await operation();
  if (!timings.has(label)) timings.set(label, []);
  timings.get(label).push(performance.now() - start);
  return result;
}

async function request(path, cookie, init = {}, status = 200) {
  const response = await fetch("http://127.0.0.1:3000/api/" + path, {
    ...init,
    headers: { origin, cookie, ...init.headers },
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  assert.equal(response.status, status, path + " returned " + response.status);
  return response;
}
async function guest() {
  const response = await request("auth/demo", "", { method: "POST" });
  assert.equal((await response.json()).user.isDemo, true);
  const cookie = response.headers
    .getSetCookie()
    .map((s) => s.split(";")[0])
    .join("; ");
  assert.ok(cookie);
  return cookie;
}
const users = await Promise.all(Array.from({ length: 4 }, () => timed("login", guest)));
const scan = await readFile("eval/demo/results.pdf");
async function upload(cookie) {
  const body = new FormData();
  body.append("file", new Blob([scan], { type: "application/pdf" }), "acceptance.pdf");
  const result = await request("documents", cookie, { method: "POST", body }, 201);
  const { id } = await result.json();
  assert.ok(id);
  const deadline = performance.now() + 60000;
  while (performance.now() < deadline) {
    const detail = await (await request("documents/" + id, cookie)).json();
    if (detail.document.status === "ready") {
      assert.deepEqual(detail.ocrPages, [2]);
      return id;
    }
    assert.notEqual(detail.document.status, "failed");
    await sleep(200);
  }
  throw Error("Scan did not become ready");
}
const docs = await Promise.all(
  users.slice(0, 2).map((cookie) => timed("upload-to-ready", () => upload(cookie))),
);
assert.notEqual(docs[0], docs[1]);
async function chat(cookie, index) {
  const id = crypto.randomUUID();
  const body = {
    id,
    previousId: null,
    provider: "demo",
    turn: {
      type: "question",
      id: crypto.randomUUID(),
      text: "Где получить результаты анализов?",
      space: docs[index] ? "personal" : "examples",
      documentIds: docs[index] ? [docs[index]] : undefined,
    },
  };
  const response = await request("chat", cookie, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const stream = await response.text();
  const frames = stream
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data: "))
    .map((line) => line.slice(6));
  assert.equal(frames.pop(), "[DONE]");
  const events = frames.map((frame) => JSON.parse(frame));
  assert.ok(!events.some((event) => event.type === "error"));
  const text = events
    .filter((event) => event.type === "text-delta")
    .map((event) => event.delta)
    .join("");
  assert.ok(text.includes("214"), "Expected room number in answer text");
  const sources = events.find((event) => event.type === "data-citations")?.data;
  assert.ok(
    sources?.some(
      (source) =>
        source.page === 2 &&
        source.content.includes("214") &&
        (!docs[index] || source.documentId === docs[index]),
    ),
    "Missing evidence on page two",
  );
  return id;
}
for (let round = 0; round < 10; round++) {
  await Promise.all(
    users.map((cookie, index) =>
      timed("library", async () => {
        const { documents } = await (await request("documents", cookie)).json();
        for (const [owner, id] of docs.entries())
          assert.equal(
            documents.some((d) => d.id === id),
            owner === index,
          );
      }),
    ),
  );
}
for (let round = 0; round < 2; round++) {
  const chats = await Promise.all(
    users.map((cookie, index) => timed("chat-stream", () => chat(cookie, index))),
  );
  for (const [index, id] of chats.entries()) {
    const other = users[(index + 1) % users.length];
    await request("chats/" + id, other, {}, 404);
    if (docs[index]) await request("documents/" + docs[index], other, {}, 404);
  }
}
for (const [label, samples] of timings) {
  samples.sort((a, b) => a - b);
  const middle = Math.floor(samples.length / 2);
  const median = samples.length % 2 ? samples[middle] : (samples[middle - 1] + samples[middle]) / 2;
  console.log(
    label,
    JSON.stringify({
      count: samples.length,
      medianMs: Math.round(median),
      minMs: Math.round(samples[0]),
      maxMs: Math.round(samples.at(-1)),
    }),
  );
}
