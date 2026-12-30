import type { Chat, Library, Turn } from "./model";
import type { Preferences } from "./storage";
import { demoIds } from "./scenarios";

export type Space = "personal" | "examples";

export function belongsTo(id: string): Space {
  return demoIds.has(id) ? "examples" : "personal";
}

// Old backups had no space. Inspect every reference, including unresolved choices.
export function references(chat: Chat) {
  const groups = new Set<Space>();
  for (const id of chat.scopeIds ?? []) groups.add(belongsTo(id));
  if (chat.scope) groups.add(belongsTo(chat.scope));
  for (const turn of chat.turns) {
    for (const id of turn.searchedIds ?? []) groups.add(belongsTo(id));
    if (turn.searchedIn) groups.add(belongsTo(turn.searchedIn));
    for (const ref of [turn.source, ...(turn.additionalSources ?? []), ...(turn.choices ?? [])]) {
      if (ref) groups.add(belongsTo(ref.id));
    }
  }
  return groups;
}

export function chatSpace(chat: Chat): Space {
  if (chat.space) return chat.space;
  const groups = references(chat);
  return groups.size === 1 && groups.has("examples") ? "examples" : "personal";
}

export function initialSelection(data: Library, preferences?: Preferences) {
  const chat =
    data.chats.find((c) => c.id === preferences?.active) ?? (!preferences?.space ? data.chats[0] : undefined);
  const space = chat
    ? chatSpace(chat)
    : (preferences?.space ?? (data.documents.length ? belongsTo(data.documents[0].id) : "personal"));
  return { space, chat };
}

export function scopeFor(chat?: Chat) {
  return chat?.scope && belongsTo(chat.scope) === chatSpace(chat) ? chat.scope : "";
}

function keepPersonal(turn: Turn): Turn[] {
  const own = (ref: { id: string }) => !demoIds.has(ref.id);
  if (turn.searchedIn && demoIds.has(turn.searchedIn)) return [];
  if (turn.choices) {
    const choices = turn.choices.filter(own);
    if (choices.length === turn.choices.length) return [turn];
    if (!choices.length) return [];
    if (choices.length === 1)
      return [{ ...turn, examplesRemoved: true, source: choices[0], choices: undefined }];
    return [
      {
        ...turn,
        examplesRemoved: true,
        choices,
        source: turn.source && own(turn.source) ? turn.source : undefined,
      },
    ];
  }
  if (!turn.source) return [turn];
  const all = [turn.source, ...(turn.additionalSources ?? [])];
  if (all.every(own)) return [turn];
  const [source, ...rest] = all.filter(own);
  return source
    ? [{ ...turn, examplesRemoved: true, source, additionalSources: rest.length ? rest : undefined }]
    : [];
}

export function resetExamples(data: Library): Library {
  const chats: Chat[] = [];
  for (const chat of data.chats) {
    if (chatSpace(chat) === "examples") continue;
    if (!chat.space && references(chat).has("examples")) {
      const turns = chat.turns.flatMap(keepPersonal);
      if (turns.length) chats.push({ ...chat, space: "personal", scope: scopeFor(chat) || undefined, turns });
    } else chats.push(chat);
  }
  return { ...data, documents: data.documents.filter((doc) => !demoIds.has(doc.id)), chats };
}
