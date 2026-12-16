import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export function uploadsDir() {
  return path.join(process.cwd(), "data", "uploads");
}

export function uploadFilePath(id: string) {
  return path.join(uploadsDir(), id);
}

export async function saveUpload(id: string, bytes: Uint8Array) {
  await mkdir(uploadsDir(), { recursive: true });
  await writeFile(uploadFilePath(id), bytes);
}

export async function readUpload(id: string) {
  return readFile(uploadFilePath(id));
}

export async function deleteUpload(id: string) {
  await rm(uploadFilePath(id), { force: true });
}
