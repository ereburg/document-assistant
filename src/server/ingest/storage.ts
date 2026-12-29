import "server-only";

import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";

export function uploadsDir() {
  const configured = process.env.UPLOADS_DIR?.trim() || process.env.UPLOAD_DIR?.trim();
  return configured ? path.resolve(configured) : path.join(process.cwd(), "data", "uploads");
}

export function uploadFilePath(id: string) {
  return path.join(/*turbopackIgnore: true*/ uploadsDir(), id);
}

export async function saveUpload(id: string, bytes: Uint8Array) {
  const directory = /*turbopackIgnore: true*/ uploadsDir();
  await mkdir(directory, { recursive: true });
  // Publish complete originals atomically. An online snapshot may still hold the previous inode.
  const pending = path.join(/*turbopackIgnore: true*/ directory, "." + randomUUID() + ".partial");
  try {
    await writeFile(pending, bytes, { flag: "wx", mode: 0o600 });
    await rename(pending, uploadFilePath(id));
  } finally {
    await rm(pending, { force: true });
  }
}

export async function readUpload(id: string) {
  return readFile(/*turbopackIgnore: true*/ uploadFilePath(id));
}

export async function deleteUpload(id: string) {
  await rm(/*turbopackIgnore: true*/ uploadFilePath(id), { force: true });
}
