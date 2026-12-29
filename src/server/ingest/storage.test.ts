import { test, expect } from "bun:test";
import { join } from "node:path";
import { link, readFile } from "node:fs/promises";
import { saveUpload, readUpload, uploadFilePath, uploadsDir } from "./storage";

test("empty production settings do not route originals to the system temp directory", () => {
  const env = process.env as Record<string, string | undefined>;
  const old = {
    UPLOADS_DIR: env.UPLOADS_DIR,
    UPLOAD_DIR: env.UPLOAD_DIR,
    NODE_ENV: env.NODE_ENV,
    CURSOR_APP_ID: env.CURSOR_APP_ID,
  };
  try {
    Object.assign(env, { UPLOADS_DIR: " ", UPLOAD_DIR: "", NODE_ENV: "production", CURSOR_APP_ID: "test" });
    expect(uploadsDir()).toBe(join(process.cwd(), "data/uploads"));
    env.UPLOADS_DIR = "/app/data/uploads";
    expect(uploadsDir()).toBe("/app/data/uploads");
  } finally {
    for (const [key, value] of Object.entries(old))
      if (value === undefined) delete env[key];
      else env[key] = value;
  }
});
test("a replacement does not modify a hard-linked snapshot", async () => {
  const id = crypto.randomUUID();
  await saveUpload(id, Buffer.from("one"));
  const copy = uploadFilePath(crypto.randomUUID());
  await link(uploadFilePath(id), copy);
  await saveUpload(id, Buffer.from("two"));
  expect(await readFile(copy, "utf8")).toBe("one");
  expect((await readUpload(id)).toString()).toBe("two");
});
