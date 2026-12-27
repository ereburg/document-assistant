import { describe, expect, it } from "bun:test";
import { BodyTooLargeError } from "@/server/http/read-body";
import { InvalidUploadFormError, readUploadForm } from "./read-upload-form";
import { textPdf } from "./text-document";

function multipartRequest(file: Uint8Array, filename: string, type: string, omitLength: boolean) {
  const boundary = "----daTestBoundary";
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${type}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  const body = Buffer.concat([head, Buffer.from(file), tail]);
  const headers = new Headers({ "content-type": `multipart/form-data; boundary=${boundary}` });
  if (!omitLength) headers.set("content-length", String(body.byteLength));
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(body);
      controller.close();
    },
  });
  return new Request("http://local/api/documents", {
    method: "POST",
    body: stream,
    headers,
    duplex: "half",
  } as RequestInit);
}

describe("readUploadForm", () => {
  it("reads a multipart PDF when Content-Length is missing", async () => {
    const pdf = textPdf("Код прайса СЕВ-41");
    const form = await readUploadForm(
      multipartRequest(pdf, "tarify.pdf", "application/pdf", true),
      10 * 1024 * 1024,
    );
    const file = form.get("file");
    expect(file).toBeInstanceOf(File);
    expect((file as File).name).toBe("tarify.pdf");
    expect((file as File).size).toBe(pdf.byteLength);
  });

  it("reads a generated PDF larger than 3 MB", async () => {
    const pdf = sizedPdf(3 * 1024 * 1024 + 128_000);
    const form = await readUploadForm(
      multipartRequest(pdf, "big.pdf", "application/pdf", true),
      10 * 1024 * 1024,
    );
    expect((form.get("file") as File).size).toBe(pdf.byteLength);
  });

  it("rejects a body past the file cap", async () => {
    const pdf = sizedPdf(70_000);
    await expect(
      readUploadForm(multipartRequest(pdf, "big.pdf", "application/pdf", true), 512),
    ).rejects.toBeInstanceOf(BodyTooLargeError);
  });

  it("rejects a non-multipart body", async () => {
    const request = new Request("http://local/api/documents", {
      method: "POST",
      headers: { "content-type": "application/pdf" },
      body: Buffer.from(textPdf("x")),
    });
    await expect(readUploadForm(request, 1024)).rejects.toBeInstanceOf(InvalidUploadFormError);
  });
});

function sizedPdf(targetBytes: number) {
  const base = Buffer.from(textPdf("Большой документ с текстовым слоем. Код СЕВ-41."));
  if (base.byteLength >= targetBytes) return new Uint8Array(base);
  const pad = Buffer.alloc(targetBytes - base.byteLength, 0x20);
  return new Uint8Array(Buffer.concat([base, pad]));
}
