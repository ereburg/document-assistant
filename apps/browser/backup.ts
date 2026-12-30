import { belongsTo, references, chatSpace } from "./spaces";
import { demoIds } from "./scenarios";
import { maxBytes, maxPages } from "./processing";
import { z } from "zod";
import { ocrLayer } from "@context/core/ocr";
import { type Library } from "./model";
import { StorageIssue, type Preferences } from "./storage";

// CTX1 | uint32 manifest size (big endian) | SHA-256 | UTF-8 manifest | sequential original files.
const magic = "CTX1";
const header = 40;
const maxManifest = 64 * 1024 * 1024;
const id = z.string().min(1).max(128);
const subset = z
  .array(id)
  .min(2)
  .refine((ids) => new Set(ids).size === ids.length);
const integer = z.number().int().nonnegative();
const hit = z.object({ quote: z.string().min(1), page: integer.positive(), score: integer.positive() });
const citation = z.object({ id, hit });
const turn = z.object({
  examplesRemoved: z.boolean().optional(),
  question: z.string().min(1),
  source: citation.optional(),
  choices: z.array(citation).min(2).optional(),
  searchedIn: id.optional(),
  searchedIds: subset.optional(),
  additionalSources: z.array(citation).max(2).optional(),
});
const space = z.enum(["personal", "examples"]).optional();
const metadata = z.object({
  preferences: z.object({ space, active: z.string(), dark: z.boolean(), collapsed: z.boolean() }),
  chats: z.array(
    z.object({
      id,
      space,
      title: z.string().trim().min(1).max(120).optional(),
      scope: id.optional(),
      scopeIds: subset.optional(),
      scopeNeedsReview: z.boolean().optional(),
      updated: integer,
      turns: z.array(turn).min(1),
    }),
  ),
  documents: z.array(
    z.object({
      id,
      prompt: z.string().optional(),
      name: z.string().min(1),
      type: z.string(),
      modified: integer,
      size: integer.positive().max(maxBytes),
      digest: z.string().length(64),
      pages: z
        .array(z.object({ text: z.string(), layer: ocrLayer.optional() }))
        .min(1)
        .max(maxPages),
    }),
  ),
});
function invalid(): never {
  throw new StorageIssue("Копия повреждена или имеет неподдерживаемый формат. Библиотека не изменена.");
}
function validate(value: unknown) {
  const checked = metadata.safeParse(value);
  if (!checked.success) invalid();
  const { documents, chats, preferences } = checked.data;
  const byId = new Map(documents.map((doc) => [doc.id, doc]));
  const ids = new Set(chats.map((chat) => chat.id));
  if (
    byId.size !== documents.length ||
    ids.size !== chats.length ||
    (preferences.active && !ids.has(preferences.active))
  )
    invalid();
  for (const doc of documents) {
    if (!!doc.prompt !== demoIds.has(doc.id)) invalid();
    for (const page of doc.pages) {
      const layer = page.layer;
      if (
        layer &&
        layer.words.some(
          ([, x, y, w, h]) =>
            x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > layer.width + 1 || y + h > layer.height + 1,
        )
      )
        invalid();
    }
  }
  for (const chat of chats) {
    const groups = references(chat);
    if (chat.space && [...groups].some((group) => group !== chat.space)) invalid();
    // Older backups may contain mixed chats. A new subset must never bridge collections.
    const group = chatSpace(chat);
    function validateScope(single?: string, ids?: string[]) {
      if (single && (!byId.has(single) || ids)) invalid();
      if (!ids) return;
      // A legacy mixed thread can contain old demo answers. Its new
      // searches are restricted to the personal collection.
      if (ids.some((item) => !byId.has(item) || belongsTo(item) !== group)) invalid();
    }
    validateScope(chat.scope, chat.scopeIds);
    for (const { source, additionalSources, choices, searchedIn, searchedIds } of chat.turns) {
      validateScope(searchedIn, searchedIds);
      if (additionalSources?.length && (!source || choices)) invalid();
      if (
        choices &&
        source &&
        !choices.some(
          (c) => c.id === source.id && c.hit.page === source.hit.page && c.hit.quote === source.hit.quote,
        )
      )
        invalid();
      for (const ref of [source, ...(additionalSources ?? []), ...(choices ?? [])]) {
        if (!ref) continue;
        if (
          (searchedIn && ref.id !== searchedIn) ||
          (searchedIds && !searchedIds.includes(ref.id)) ||
          !byId.get(ref.id)?.pages[ref.hit.page - 1]?.text.includes(ref.hit.quote)
        )
          invalid();
      }
    }
  }
  return checked.data;
}
async function digest(blob: Blob) {
  const bytes = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return new Uint8Array(bytes);
}
async function hex(blob: Blob) {
  return Array.from(await digest(blob), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function exportCopy(data: Library, preferences: Preferences) {
  const documents = [];
  for (const { id, prompt, file, pages } of data.documents) {
    documents.push({
      id,
      prompt,
      name: file.name,
      type: file.type,
      modified: file.lastModified,
      size: file.size,
      digest: await hex(file),
      pages: pages.map(({ text, layer }) => ({ text, layer })),
    });
  }
  const manifest = new Blob([JSON.stringify(validate({ documents, chats: data.chats, preferences }))]);
  if (manifest.size > maxManifest)
    throw new StorageIssue("Тексты и разметка превышают 64 МиБ. Копия не создана.");
  const length = new ArrayBuffer(4);
  new DataView(length).setUint32(0, manifest.size);
  return new Blob(
    [magic, length, await digest(manifest), manifest, ...data.documents.map((doc) => doc.file)],
    { type: "application/octet-stream" },
  );
}
export async function importCopy(copy: Blob) {
  if (copy.size < header || (await copy.slice(0, 4).text()) !== magic) invalid();
  const prefix = await copy.slice(0, header).arrayBuffer();
  const size = new DataView(prefix).getUint32(4);
  let offset = header + size;
  if (size > maxManifest || offset > copy.size) invalid();
  const manifest = copy.slice(header, offset);
  const hash = await digest(manifest);
  if (new Uint8Array(prefix, 8).some((b, i) => b !== hash[i])) invalid();
  let parsed: unknown;
  try {
    parsed = JSON.parse(await manifest.text());
  } catch {
    invalid();
  }
  const { preferences, documents, chats } = validate(parsed);
  const data: Library = { revision: 0, documents: [], chats };
  for (const { id, name, pages, prompt, type, modified, size, digest } of documents) {
    const bytes = copy.slice(offset, offset + size);
    if (bytes.size !== size || (await hex(bytes)) !== digest) invalid();
    if (type === "text/markdown") {
      if (!["tarify", "pravila"].includes(id) || pages.length !== 1 || (await bytes.text()) !== pages[0].text)
        invalid();
    } else if (!(await bytes.slice(0, 1024).text()).includes("%PDF-")) invalid();
    const file = new File([bytes], name, { type, lastModified: modified });
    data.documents.push({ id, file, pages, prompt });
    offset += size;
  }
  if (offset !== copy.size) invalid();
  return { data, preferences };
}
