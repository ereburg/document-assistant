import type { Chat, DocumentItem } from "./model";
import { scopeFor } from "./spaces";

export type Selection = { ids: string[]; review?: boolean };
export type Draft = { text: string; selection: Selection };
export function selected(chat?: Chat): Selection {
  const single = scopeFor(chat);
  return { ids: chat?.scopeIds ?? (single ? [single] : []), review: chat?.scopeNeedsReview };
}
export function restrict(selection: Selection, files: DocumentItem[]) {
  if (!selection.ids.length) return selection;
  const valid = new Set(files.map((item) => item.id));
  const ids = selection.ids.filter((id) => valid.has(id));
  return ids.length === selection.ids.length ? selection : { ids, review: true };
}
export function matches(chat: Chat | undefined, ids: string[]) {
  const before = selected(chat);
  return !before.review && ids.length === before.ids.length && ids.every((id) => before.ids.includes(id));
}
export function fileLabels(files: DocumentItem[]) {
  const counts = new Map<string, number>();
  const positions = new Map<string, number>();
  for (const { file } of files) counts.set(file.name, (counts.get(file.name) ?? 0) + 1);
  return files.map(({ file, pages }) => {
    const name = file.name;
    if (counts.get(name) === 1) return name;
    const index = (positions.get(name) ?? 0) + 1;
    positions.set(name, index);
    return name + " · " + pages.length + " стр. · №" + index;
  });
}

export function scopeLabel(files: DocumentItem[], ids: string[], samples: boolean, review = false) {
  if (review) return "Уточнить выбор";
  if (!ids.length) return samples ? "Все примеры" : "Все документы";
  if (ids.length > 1) return "Выбрано · " + ids.length;
  return fileLabels(files)[files.findIndex((doc) => doc.id === ids[0])] ?? "Уточнить выбор";
}
