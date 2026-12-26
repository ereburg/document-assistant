import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "bun:test";
import { parseDocument } from "./parse";

const docs = path.resolve(import.meta.dirname, "../../../eval/docs");

describe("parseDocument demo files", () => {
  it("reads the fictional clinic pdf", async () => {
    const bytes = new Uint8Array(await readFile(path.join(docs, "tarify-severnaya.pdf")));
    const pages = await parseDocument(bytes, "pdf");
    expect(pages.map((page) => page.text).join("\n")).toContain("код прайса СЕВ-41");
    expect(pages[0]?.page).toBe(1);
  });

  it("reads the fictional clinic docx", async () => {
    const bytes = new Uint8Array(await readFile(path.join(docs, "pamyatka-severnaya.docx")));
    const pages = await parseDocument(bytes, "docx");
    expect(pages.map((page) => page.text).join("\n")).toContain("Памятка DOCX: возьмите паспорт и полис ОМС");
  });

  it("reads the rules markdown", async () => {
    const bytes = new Uint8Array(await readFile(path.join(docs, "pravila-kliniki-severnaya.md")));
    const pages = await parseDocument(bytes, "md");
    expect(pages[0]?.text).toContain("Запись к врачу открыта ежедневно с 07:30 до 20:00.");
  });
});
