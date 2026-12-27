import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "bun:test";
import { demoDocuments } from "./demo-sources";
import { parseDocument } from "./parse";
import { textDocx, textPdf } from "./text-document";

const docs = path.resolve(import.meta.dirname, "../../../eval/docs");

describe("parseDocument demo files", () => {
  it("reads the fictional clinic pdf", async () => {
    const source = demoDocuments.find((document) => document.name === "tarify-severnaya.pdf");
    if (!source) throw new Error("missing tariff text");
    const pages = await parseDocument(textPdf(source.text), "pdf");
    expect(pages.map((page) => page.text).join("\n")).toContain("код прайса СЕВ-41");
    expect(pages[0]?.page).toBe(1);
  });

  it("reads the fictional clinic docx", async () => {
    const source = demoDocuments.find((document) => document.name === "pamyatka-severnaya.docx");
    if (!source) throw new Error("missing memo text");
    const pages = await parseDocument(textDocx(source.text), "docx");
    expect(pages.map((page) => page.text).join("\n")).toContain("Памятка DOCX: возьмите паспорт и полис ОМС");
  });

  it("reads the rules markdown", async () => {
    const bytes = new Uint8Array(await readFile(path.join(docs, "pravila-kliniki-severnaya.md")));
    const pages = await parseDocument(bytes, "md");
    expect(pages[0]?.text).toContain("Запись к врачу открыта ежедневно с 07:30 до 20:00.");
  });
});
