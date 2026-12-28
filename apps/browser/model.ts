import { demoDocuments } from "@context/demo-data";
import { ocrLayer, type OcrLayer } from "@context/core/ocr";
import { buildSearch } from "./search";
export { fragments } from "./search";

export type Sheet = { text: string; chunks?: string[]; layer?: OcrLayer };
export type LocalPdf = { file: File; pages: Sheet[] };
export type Hit = { page: number; quote: string; score: number };

export function answer(pages: Sheet[], question: string): Hit | null {
  return buildSearch([{ id: "single", pages }])(question)[0]?.hit ?? null;
}
export type Citation = { id: string; hit: Hit };
export type DocumentItem = LocalPdf & { id: string; prompt?: string };
export type Turn = { question: string; source?: Citation; additionalSources?: Citation[] };
export type Chat = { id: string; turns: Turn[]; scope?: string; updated: number };
export type Library = { documents: DocumentItem[]; chats: Chat[]; revision: number };
export const empty: Library = { documents: [], chats: [], revision: 0 };
const indexes = new WeakMap<DocumentItem[], ReturnType<typeof buildSearch>>();
export function questionFor(
  documents: DocumentItem[],
  question: string,
  scope?: string,
  previous?: Turn,
): Turn {
  let search = indexes.get(documents);
  if (!search) {
    search = buildSearch(documents);
    indexes.set(documents, search);
  }
  const [source, ...additionalSources] = search(question, scope, previous);
  return additionalSources.length ? { question, source, additionalSources } : { question, source };
}
export function withoutDocument(data: Library, id: string): Library {
  return {
    ...data,
    documents: data.documents.filter((d) => d.id !== id),
    chats: data.chats.flatMap((chat) => {
      const turns = chat.turns.filter(
        (t) => t.source?.id !== id && !t.additionalSources?.some((s) => s.id === id),
      );
      return turns.length ? [{ ...chat, turns, scope: chat.scope === id ? undefined : chat.scope }] : [];
    }),
  };
}

async function resource(name: string) {
  const response = await fetch("./" + name);
  if (!response.ok) throw Error("Пример недоступен");
  return response;
}

export async function examples(): Promise<DocumentItem[]> {
  const [pdf, scan] = await Promise.all([
    resource("example.pdf").then((r) => r.blob()),
    resource("example.json").then((r) => r.json()),
  ]);
  const first: DocumentItem = {
    id: "scan",
    file: new File([pdf], "Памятка пациента.pdf", { type: "application/pdf" }),
    pages: [{ text: scan.pages[0].text }, { text: scan.pages[1].text, layer: ocrLayer.parse(scan.layer) }],
    prompt: "Где получить результаты анализов?",
  };
  const texts = [
    ["tarify", "Тарифы клиники", "Сколько стоит первичный приём терапевта?"],
    ["pravila", "Правила записи", "Когда открыта запись?"],
  ].map(([id, title, prompt]) => {
    const text = demoDocuments.find((d) => d.kind === "md" && d.name.startsWith(id))!.text;
    return {
      id,
      prompt,
      file: new File([text], title + ".md", { type: "text/markdown" }),
      pages: [{ text }],
    };
  });
  return [first, ...texts];
}
