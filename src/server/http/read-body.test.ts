import { describe, expect, it } from "bun:test";
import { BodyTooLargeError, readBodyLimited } from "./read-body";

function requestWithBody(text: string, contentLength?: string) {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(text));
      controller.close();
    },
  });
  const headers = new Headers();
  if (contentLength) headers.set("content-length", contentLength);
  return new Request("http://local/api/chat", {
    method: "POST",
    body: stream,
    headers,
    duplex: "half",
  } as RequestInit);
}

describe("readBodyLimited", () => {
  it("reads a body that does not declare its length and stops past the cap", async () => {
    const body = await readBodyLimited(requestWithBody("hello"), 10);
    expect(new TextDecoder().decode(body)).toBe("hello");
    await expect(readBodyLimited(requestWithBody("123456", "3"), 2)).rejects.toBeInstanceOf(
      BodyTooLargeError,
    );
    await expect(readBodyLimited(requestWithBody("123456"), 4)).rejects.toBeInstanceOf(BodyTooLargeError);
  });
});
