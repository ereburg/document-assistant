import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";

const base = "http://127.0.0.1:" + Number(process.env.PORT ?? 3197) + "/api/documents";
async function session() {
  const response = await fetch(base);
  assert.equal(response.status, 200);
  return { cookie: response.headers.get("set-cookie").split(";")[0] };
}
const owner = await session();
const other = await session();
assert.notEqual(owner.cookie, other.cookie);
const body = new FormData();
body.set("file", new Blob(["# Правила\n\nПриём с 09:00."]), "smoke.md");
const upload = await fetch(base, { method: "POST", headers: owner, body });
assert.equal(upload.status, 201);
const { id } = await upload.json();
const url = base + "/" + id;
const remove = (headers) => fetch(base, { method: "DELETE", headers, body: JSON.stringify({ id }) });
try {
  assert.equal((await fetch(url, { headers: other })).status, 404);
  assert.equal((await remove(other)).status, 404);
  let result;
  for (let i = 0; i < 30; i++) {
    result = await (await fetch(url, { headers: owner })).json();
    if (result.document.status === "ready") break;
    await sleep(500);
  }
  assert.equal(result.document.status, "ready");
  assert.equal(result.document.pageCount, null);
  assert.equal(result.document.processedChunks, result.chunks.length);
  assert.equal(result.document.totalChunks, result.chunks.length);
  assert.equal((await fetch(url, { method: "POST", headers: owner })).status, 409);
  assert.match(result.chunks[0].content, /09:00/);
  assert.equal("sessionId" in result.document, false);
  const list = await (await fetch(base, { headers: owner })).json();
  assert.ok(list.documents.every((row) => !("sessionId" in row || "claimId" in row)));
} finally {
  assert.equal((await remove(owner)).status, 200);
}
assert.equal((await fetch(url, { headers: owner })).status, 404);
const invalid = new FormData();
invalid.set("file", new Blob(["   "]), "empty.md");
const response = await fetch(base, { method: "POST", headers: owner, body: invalid });
assert.equal(response.status, 201);
const failed = await response.json();
const failedUrl = base + "/" + failed.id;
try {
  let status;
  for (let i = 0; i < 30; i++) {
    status = (await (await fetch(failedUrl, { headers: owner })).json()).document.status;
    if (status === "failed") break;
    await sleep(500);
  }
  assert.equal(status, "failed");
  assert.equal((await fetch(failedUrl, { method: "POST", headers: other })).status, 409);
  assert.equal((await fetch(failedUrl, { method: "POST", headers: owner })).status, 202);
} finally {
  assert.equal(
    (
      await fetch(base, {
        method: "DELETE",
        headers: owner,
        body: JSON.stringify({ id: failed.id }),
      })
    ).status,
    200,
  );
}
console.log("Passed: session isolation, worker, fragments, public fields, retry, deletion");
