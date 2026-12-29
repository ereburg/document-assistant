import { empty, fragments, type Library, type DocumentItem, type LocalPdf, type Chat } from "./model";
import type { OcrLayer } from "@context/core/ocr";

const name = "context-browser-poc";
const stores = ["documents", "files", "pages", "layers", "chunks", "chats", "settings"];
type Catalog = { documents: string[]; chats: string[]; revision: number };
export type Preferences = {
  space?: import("./spaces").Space;
  dark: boolean;
  collapsed: boolean;
  active: string;
};
export class StorageIssue extends Error {}
export function message(e: unknown) {
  if (e instanceof StorageIssue) return e.message;
  if (e instanceof Error && e.name === "QuotaExceededError")
    return "Недостаточно места в браузере. Скачайте копию и освободите место. Изменения не сохранены.";
  return "Не удалось записать данные в браузер. Предыдущая версия сохранена.";
}

type StoredFile = { name: string; type: string; lastModified: number; bytes: ArrayBuffer };
function writeDoc(tx: IDBTransaction, doc: DocumentItem, stored?: StoredFile) {
  const { id, file, pages, prompt } = doc;
  tx.objectStore("documents").put({ id, prompt }, id);
  tx.objectStore("files").put(stored ?? file, id);
  tx.objectStore("pages").put(
    pages.map((page) => page.text),
    id,
  );
  tx.objectStore("chunks").put(
    pages.map((page) => fragments(page.text)),
    id,
  );
  const layers = tx.objectStore("layers");
  if (pages.some((p) => p.layer))
    layers.put(
      pages.map((p) => p.layer),
      id,
    );
  else layers.delete(id);
}
function catalog(tx: IDBTransaction, data: Library) {
  tx.objectStore("settings").put(
    {
      revision: data.revision,
      documents: data.documents.map((d) => d.id),
      chats: data.chats.map((c) => c.id),
    } satisfies Catalog,
    "catalog",
  );
}

function connect() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 3);
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(
        new StorageIssue("Закройте другие вкладки Контекста и перезагрузите страницу для обновления базы."),
      );
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) {
        db.close();
        return;
      }
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onupgradeneeded = (event) => {
      const db = request.result,
        tx = request.transaction!;
      if (blocked) {
        tx.abort();
        return;
      }
      if (event.oldVersion === 2) return; // v2 already has a catalog. Read its File records lazily.
      for (const key of stores) if (!db.objectStoreNames.contains(key)) db.createObjectStore(key);
      // IndexedDB rolls back the schema and the legacy value together on failure.
      const docs = tx.objectStore("documents");
      const get = docs.get("current");
      get.onsuccess = () => {
        try {
          const old = get.result as Library | LocalPdf | undefined;
          const data =
            old && "file" in old ? { ...empty, documents: [{ ...old, id: "legacy" }] } : (old ?? empty);
          if (
            !Number.isSafeInteger(data.revision) ||
            new Set(data.documents.map((d) => d.id)).size !== data.documents.length ||
            new Set(data.chats.map((c) => c.id)).size !== data.chats.length
          )
            throw Error();
          docs.delete("current");
          for (const d of data.documents) {
            if (!(d.file instanceof File) || !d.pages.length) throw Error();
            writeDoc(tx, d);
          }
          for (const chat of data.chats) {
            if (!chat.turns.length) throw Error();
            tx.objectStore("chats").put(chat, chat.id);
          }
          catalog(tx, data);
        } catch {
          tx.abort();
        }
      };
    };
  });
}

function request<T>(op: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    op.onsuccess = () => resolve(op.result);
    op.onerror = () => reject(op.error);
  });
}
async function transaction<T>(
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction) => Promise<T>,
  keys = stores,
) {
  const db = await connect();
  try {
    const tx = db.transaction(keys, mode);
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new StorageIssue("Операция отменена."));
    });
    try {
      const [value] = await Promise.all([run(tx), done]);
      return value;
    } catch (e) {
      try {
        tx.abort();
      } catch {
        /* Already aborted by IndexedDB. */
      }
      throw e;
    }
  } finally {
    db.close();
  }
}

async function documentFrom(tx: IDBTransaction, id: string): Promise<DocumentItem> {
  const get = <T>(key: string) => request<T>(tx.objectStore(key).get(id));
  const [doc, stored, text, layers, chunks] = await Promise.all([
    get<Pick<DocumentItem, "id" | "prompt">>("documents"),
    get<File | StoredFile>("files"),
    get<string[]>("pages"),
    get<(OcrLayer | undefined)[] | undefined>("layers"),
    get<string[][]>("chunks"),
  ]);
  const file =
    stored instanceof File
      ? stored
      : stored?.bytes instanceof ArrayBuffer
        ? new File([stored.bytes], stored.name, { type: stored.type, lastModified: stored.lastModified })
        : undefined;
  if (doc?.id !== id || !(file instanceof File) || !text?.length)
    throw new StorageIssue("Не удалось прочитать все файлы. База оставлена без изменений.");
  return { ...doc, file, pages: text.map((text, i) => ({ text, layer: layers?.[i], chunks: chunks?.[i] })) };
}
export function readLibrary() {
  return transaction("readonly", async (tx) => {
    const settings = tx.objectStore("settings");
    const [index, preferences] = await Promise.all([
      request<Catalog>(settings.get("catalog")),
      request<Preferences | undefined>(settings.get("preferences")),
    ]);
    const [documents, chats] = await Promise.all([
      Promise.all(index.documents.map((id) => documentFrom(tx, id))),
      Promise.all(index.chats.map((id) => request<Chat>(tx.objectStore("chats").get(id)))),
    ]);
    if (chats.some((c) => !c?.turns.length))
      throw new StorageIssue("Не удалось восстановить историю. База оставлена без изменений.");
    return { data: { documents, chats, revision: index.revision }, preferences };
  });
}
async function guard(tx: IDBTransaction, revision: number) {
  const index = await request<Catalog>(tx.objectStore("settings").get("catalog"));
  if (index.revision !== revision)
    throw new StorageIssue("Данные изменились в другой вкладке. Обновите страницу.");
}
export function savePreferences(preferences: Preferences, revision: number) {
  return transaction(
    "readwrite",
    async (tx) => {
      await guard(tx, revision);
      tx.objectStore("settings").put(preferences, "preferences");
    },
    ["settings"],
  );
}

export async function saveLibrary(previous: Library, next: Library, preferences?: Preferences) {
  // Private WebKit can stall when persisting File objects. Finish async reads before opening the transaction.
  const documents = new Map(previous.documents.map((d) => [d.id, d]));
  const changed = new Map<string, StoredFile>();
  for (const doc of next.documents) {
    if (documents.get(doc.id) === doc) continue;
    const { name, type, lastModified } = doc.file;
    changed.set(doc.id, { name, type, lastModified, bytes: await doc.file.arrayBuffer() });
  }
  return transaction("readwrite", async (tx) => {
    await guard(tx, previous.revision);
    const result = { ...next, revision: previous.revision + 1 };
    for (const doc of next.documents) {
      if (changed.has(doc.id)) writeDoc(tx, doc, changed.get(doc.id));
      documents.delete(doc.id);
    }
    for (const id of documents.keys())
      for (const key of ["documents", "files", "pages", "chunks", "layers"]) tx.objectStore(key).delete(id);
    const chats = new Map(previous.chats.map((c) => [c.id, c]));
    for (const chat of next.chats) {
      if (chats.get(chat.id) !== chat) tx.objectStore("chats").put(chat, chat.id);
      chats.delete(chat.id);
    }
    for (const id of chats.keys()) tx.objectStore("chats").delete(id);
    catalog(tx, result);
    if (preferences) tx.objectStore("settings").put(preferences, "preferences");
    return result;
  });
}
