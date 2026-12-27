import { describe, expect, it } from "bun:test";
import { demoDocuments } from "./demo-sources";
import { assertZipUncompressedSize, docxToText } from "./docx-text";
import { textDocx } from "./text-document";

describe("docxToText", () => {
  it("reads the demo memo without expanding the whole archive", async () => {
    const source = demoDocuments.find((document) => document.kind === "docx");
    if (!source) throw new Error("missing memo text");
    const bytes = textDocx(source.text);
    expect(assertZipUncompressedSize(bytes)).toBeLessThan(20_000);
    const text = await docxToText(bytes);
    expect(text.length).toBeGreaterThan(20);
  });

  it("rejects a zip that claims a huge unpacked size", () => {
    const bomb = fakeZip("word/document.xml", 50_000_000);
    expect(() => assertZipUncompressedSize(bomb)).toThrow(/распаковывается/);
  });
});

function fakeZip(name: string, uncompressed: number) {
  const nameBytes = Buffer.from(name);
  const local = Buffer.alloc(30 + nameBytes.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(nameBytes.length, 26);
  nameBytes.copy(local, 30);
  const central = Buffer.alloc(46 + nameBytes.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt32LE(uncompressed, 24);
  central.writeUInt16LE(nameBytes.length, 28);
  nameBytes.copy(central, 46);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length, 12);
  eocd.writeUInt32LE(local.length, 16);
  return new Uint8Array(Buffer.concat([local, central, eocd]));
}
