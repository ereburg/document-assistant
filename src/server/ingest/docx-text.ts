import "server-only";

import { createInflateRaw } from "node:zlib";
import { cleanText } from "./clean";

const maxUncompressedBytes = 1_500_000;

export function assertZipUncompressedSize(bytes: Uint8Array) {
  const total = zipUncompressedTotal(bytes);
  if (total > maxUncompressedBytes) {
    throw new Error("Файл Word слишком сильно распаковывается. Сократите документ и загрузите снова.");
  }
  return total;
}

export async function docxToText(bytes: Uint8Array) {
  assertZipUncompressedSize(bytes);
  const xml = await readZipEntry(bytes, "word/document.xml", maxUncompressedBytes);
  const text = cleanText(docxXmlToText(xml));
  if (text.length > 400_000)
    throw new Error("В файле слишком много текста. Сократите документ и загрузите снова.");
  return text;
}

function docxXmlToText(xml: string) {
  return xml
    .replace(/<w:tab\/>/g, "\t")
    .replace(/<w:br\/>/g, "\n")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function zipUncompressedTotal(bytes: Uint8Array) {
  let total = 0;
  for (const entry of centralDirectory(bytes)) {
    if (entry.uncompressed > maxUncompressedBytes || entry.uncompressed === 0xffffffff) {
      throw new Error("Файл Word слишком сильно распаковывается. Сократите документ и загрузите снова.");
    }
    total += entry.uncompressed;
  }
  return total;
}

type ZipEntry = {
  name: string;
  method: number;
  compressed: number;
  uncompressed: number;
  localOffset: number;
};

function centralDirectory(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEocd(bytes);
  const count = view.getUint16(eocd + 10, true);
  const size = view.getUint32(eocd + 12, true);
  const offset = view.getUint32(eocd + 16, true);
  if (offset > bytes.length || size > bytes.length - offset) throw new Error("Файл Word повреждён");
  const entries: ZipEntry[] = [];
  let cursor = offset;
  for (let index = 0; index < count; index += 1) {
    if (view.getUint32(cursor, true) !== 0x02014b50) throw new Error("Файл Word повреждён");
    const method = view.getUint16(cursor + 10, true);
    const compressed = view.getUint32(cursor + 20, true);
    const uncompressed = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    entries.push({ name, method, compressed, uncompressed, localOffset });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function readZipEntry(bytes: Uint8Array, name: string, maxBytes: number) {
  const entry = centralDirectory(bytes).find((item) => item.name === name);
  if (!entry) throw new Error("В файле не нашлось текста");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const offset = entry.localOffset;
  if (view.getUint32(offset, true) !== 0x04034b50) throw new Error("Файл Word повреждён");
  const nameLength = view.getUint16(offset + 26, true);
  const extraLength = view.getUint16(offset + 28, true);
  const start = offset + 30 + nameLength + extraLength;
  const compressed = bytes.subarray(start, start + entry.compressed);
  if (entry.method === 0) return new TextDecoder().decode(compressed.subarray(0, maxBytes));
  if (entry.method !== 8) throw new Error("Файл Word повреждён");
  const inflated = await inflateLimited(Buffer.from(compressed), maxBytes);
  return new TextDecoder().decode(inflated);
}

function inflateLimited(data: Buffer, maxBytes: number) {
  return new Promise<Buffer>((resolve, reject) => {
    const inflate = createInflateRaw();
    const chunks: Buffer[] = [];
    let total = 0;
    inflate.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        inflate.destroy();
        reject(new Error("Файл Word слишком сильно распаковывается. Сократите документ и загрузите снова."));
        return;
      }
      chunks.push(chunk);
    });
    inflate.on("error", () => reject(new Error("Файл Word повреждён")));
    inflate.on("end", () => resolve(Buffer.concat(chunks)));
    inflate.end(data);
  });
}

function findEocd(bytes: Uint8Array) {
  const start = Math.max(0, bytes.length - 66_000);
  for (let index = bytes.length - 22; index >= start; index -= 1) {
    if (
      bytes[index] === 0x50 &&
      bytes[index + 1] === 0x4b &&
      bytes[index + 2] === 0x05 &&
      bytes[index + 3] === 0x06
    )
      return index;
  }
  throw new Error("Файл Word повреждён");
}
