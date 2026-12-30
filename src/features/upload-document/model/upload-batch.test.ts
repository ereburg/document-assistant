import { expect, it } from "bun:test";
import { UploadFailure } from "../api/upload-document";
import { retryUpload, selectUploads, uploadBatch, type UploadRow } from "./upload-batch";

const files = () => [new File(["A"], "same.pdf"), new File(["B"], "same.pdf"), new File(["C"], "third.pdf")];
const ignore = () => {};

it("distinguishes duplicate names and only resends the selected failed operation", async () => {
  const batch = selectUploads(files());
  const sent: string[] = [];
  const { signal } = new AbortController();
  const first = await uploadBatch(
    batch,
    async (_, operation) => {
      sent.push(operation);
      if (sent.length === 2) throw Error("offline");
    },
    ignore,
    signal,
  );
  expect(first?.map((row) => row.state)).toEqual(["accepted", "failed", "failed"]);
  expect(first?.[0].file).toBeUndefined();
  expect(first?.[1].file).toBe(batch[1].file);
  expect(batch[0].operation).not.toBe(batch[1].operation);
  const second = await uploadBatch(
    retryUpload(first!, batch[1].operation),
    async (_, key) => sent.push(key),
    ignore,
    signal,
  );
  expect(sent).toEqual([batch[0].operation, batch[1].operation, batch[1].operation]);
  expect(second?.map((row) => row.state)).toEqual(["accepted", "accepted", "failed"]);
  expect(selectUploads(files())[0].operation).not.toBe(batch[0].operation);
});

it("clears retained files and stops on a session change", async () => {
  const batch = selectUploads(files());
  let visible: UploadRow[] = batch;
  let count = 0;
  await expect(
    uploadBatch(
      batch,
      async () => {
        count++;
        throw new UploadFailure("expired", 403, false);
      },
      (next) => {
        visible = next;
      },
      new AbortController().signal,
    ),
  ).rejects.toThrow("expired");
  expect(visible).toHaveLength(0);
  expect(count).toBe(1);
});

it("ignores late responses after the upload view closes", async () => {
  const controller = new AbortController();
  let count = 0;
  const result = await uploadBatch(
    selectUploads(files()),
    async () => {
      count++;
      controller.abort();
    },
    ignore,
    controller.signal,
  );
  expect(result).toBeUndefined();
  expect(count).toBe(1);
});

it("continues after format errors and never retries invalid files", async () => {
  const batch = selectUploads([new File([], "empty.pdf"), ...files()]);
  const result = await uploadBatch(
    batch,
    async (file) => {
      if (file.name === "same.pdf") throw new UploadFailure("unsupported", 415, false);
    },
    ignore,
    new AbortController().signal,
  );
  expect(result?.map((row) => row.state)).toEqual(["failed", "failed", "failed", "accepted"]);
  expect(result?.every((row) => !row.file)).toBe(true);
});
