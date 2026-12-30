import { demoDocuments } from "@context/demo-data";
import { ocrLayer, type OcrLayer } from "@context/core/ocr";
import { buildSearch, isOverview } from "./search";
export { fragments } from "./passage";

export type Sheet = { text: string; chunks?: string[]; layer?: OcrLayer };
export type LocalPdf = { file: File; pages: Sheet[] };
export type Hit = { page: number; quote: string; score: number };

export function answer(pages: Sheet[], question: string): Hit | null {
  const hits = buildSearch([{ id: "single", pages }])(question);
  return hits.length === 1 ? hits[0].hit : null;
}
export type Citation = { id: string; hit: Hit };
export type DocumentItem = LocalPdf & { id: string; prompt?: string };
export type Turn = {
  examplesRemoved?: boolean;
  question: string;
  source?: Citation;
  additionalSources?: Citation[];
  choices?: Citation[];
  searchedIn?: string;
  searchedIds?: string[];
};
export type Chat = {
  space?: import("./spaces").Space;
  id: string;
  turns: Turn[];
  title?: string;
  scope?: string;
  scopeIds?: string[];
  scopeNeedsReview?: boolean;
  updated: number;
};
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
  const hits = search(question, scope, previous);
  if (!hits.length) return { question, searchedIn: scope };
  if (hits.length > 1 && !isOverview(question)) return { question, choices: hits, searchedIn: scope };
  const [source, ...additionalSources] = hits;
  return additionalSources.length ? { question, source, additionalSources } : { question, source };
}
export function selectChoice(chat: Chat, index: number, choice?: Citation): Chat {
  const turn = chat.turns[index];
  if (!turn.choices || (choice && !turn.choices.includes(choice))) return chat;
  const turns = chat.turns.map((t, i) => (i === index ? { ...turn, source: choice } : t));
  const scope = index === turns.length - 1 ? (choice?.id ?? turn.searchedIn) : chat.scope;
  if (index !== turns.length - 1) return { ...chat, turns };
  return {
    ...chat,
    turns,
    scope,
    scopeIds: choice ? undefined : turn.searchedIds,
    scopeNeedsReview: choice ? undefined : chat.scopeNeedsReview,
  };
}

export function withoutDocument(data: Library, id: string): Library {
  return {
    ...data,
    documents: data.documents.filter((d) => d.id !== id),
    chats: data.chats.flatMap((chat) => {
      const turns = chat.turns.flatMap((turn): Turn[] => {
        if (
          turn.source?.id === id ||
          turn.searchedIn === id ||
          turn.additionalSources?.some((s) => s.id === id)
        )
          return [];
        if (turn.searchedIds?.includes(id)) {
          const left = turn.searchedIds.filter((key) => key !== id);
          turn = {
            ...turn,
            searchedIds: left.length > 1 ? left : undefined,
            searchedIn: left.length === 1 ? left[0] : undefined,
          };
        }
        if (!turn.choices?.some((s) => s.id === id)) return [turn];
        // Never infer a selection after deletion. Keep an explicit choice from another PDF.
        if (!turn.source) return [];
        const choices = turn.choices.filter((s) => s.id !== id);
        return [{ ...turn, choices: choices.length > 1 ? choices : undefined }];
      });
      if (!turns.length) return [];
      if (chat.scope !== id && !chat.scopeIds?.includes(id)) return [{ ...chat, turns }];
      const left = chat.scopeIds?.filter((key) => key !== id) ?? [];
      return [
        {
          ...chat,
          turns,
          scope: left.length === 1 ? left[0] : undefined,
          scopeIds: left.length > 1 ? left : undefined,
          scopeNeedsReview: true,
        },
      ];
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
