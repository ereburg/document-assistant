import "server-only";

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export function uploadsDir() {
  if (process.env.UPLOADS_DIR) return process.env.UPLOADS_DIR;
  if (process.env.UPLOAD_DIR) return process.env.UPLOAD_DIR;
  if (process.env.NODE_ENV === "production" || process.env.CURSOR_APP_ID)
    return path.join(os.tmpdir(), "da-uploads");
  return path.join(process.cwd(), "data", "uploads");
}

export function uploadFilePath(id: string) {
  return path.join(/*turbopackIgnore: true*/ uploadsDir(), id);
}

export async function saveUpload(id: string, bytes: Uint8Array) {
  const directory = /*turbopackIgnore: true*/ uploadsDir();
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(/*turbopackIgnore: true*/ directory, id), bytes);
}

export async function readUpload(id: string) {
  return readFile(/*turbopackIgnore: true*/ uploadFilePath(id));
}

export async function deleteUpload(id: string) {
  await rm(/*turbopackIgnore: true*/ uploadFilePath(id), { force: true });
}
