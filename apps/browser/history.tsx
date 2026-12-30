import { useRef, useState } from "react";
import { Input } from "@context/ui/fields";
import { Action } from "@context/ui/button";
import { HistoryItem } from "@context/ui/workspace";
import { HistoryMenu, type HistoryChange } from "@context/ui/history";
import type { Chat } from "./model";
import "./history.css";

export function History({
  chats,
  current,
  select,
  change,
  disabled,
}: {
  chats: Chat[];
  current?: string;
  select: (id: string) => void;
  change: (command: HistoryChange) => Promise<void>;
  disabled: boolean;
}) {
  const [query, search] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const filter = query.trim().toLowerCase();
  const labels = new Map<string, number>();
  const rows = chats
    .map((chat) => {
      const title = chat.title || chat.turns[0].question;
      labels.set(title, (labels.get(title) ?? 0) + 1);
      return { id: chat.id, title, updated: chat.updated };
    })
    .filter((row) => row.title.toLowerCase().includes(filter));
  return (
    <div className="history">
      <div className="caption">История диалогов</div>
      <Input
        type="search"
        ref={input}
        aria-label="Поиск по названию"
        placeholder="Найти диалог"
        value={query}
        onChange={(event) => search(event.target.value)}
      />
      {rows.length === 0 && <p role="status">Диалоги не найдены</p>}
      {rows.map((row) => (
        <HistoryItem key={row.id} current={row.id === current}>
          <Action
            title={row.title}
            onClick={() => select(row.id)}
            aria-current={row.id === current ? "page" : undefined}
            className="chat-link"
          >
            {row.title}
            {labels.get(row.title)! > 1 && <small>{new Date(row.updated).toLocaleString("ru-RU")}</small>}
          </Action>
          <HistoryMenu
            row={row}
            disabled={disabled}
            change={async (command) => {
              await change(command);
              if (command.kind === "rename") search("");
              if (command.kind === "delete" || filter)
                requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
            }}
          />
        </HistoryItem>
      ))}
    </div>
  );
}
