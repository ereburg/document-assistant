import { Tabs } from "@/shared/ui/states";
import { HistoryEditor, type HistoryChange } from "@context/ui/history";
import { Input } from "@/shared/ui/input";
import { DialogSurface } from "@/shared/ui/dialog";
import { Action, Button } from "@/shared/ui/button";
import { CloseIcon, DeleteIcon, SearchIcon } from "@/shared/ui/icons";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FileText, MessageSquare, Pencil } from "lucide-react";

import Link from "next/link";
import { useResource } from "@/shared/lib/use-resource";
import { useHistory } from "../model/use-history";
import { documentList, documentKeys } from "@/entities/document";
import { type ChatSummary } from "@/entities/chat";

type Props = {
  change: (command: HistoryChange) => Promise<void>;
  current: string;
  space: "examples" | "personal" | "legacy";
  close: () => void;
  select: (id: string | null) => void;
};

type Action = { row: ChatSummary; kind: "rename" | "delete" };

export function HistoryDialog({ space, change, current, select, close }: Props) {
  const [section, choose] = useState(space);
  const [search, setSearch] = useState("");
  const { rows, refresh, hasMore, loading, more, error: loadError } = useHistory(search, section);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 200);
    return () => clearTimeout(timer);
  }, [query]);
  const { data } = useResource(documentKeys.list, documentList, "Файлы недоступны");
  const files =
    section !== "legacy" && query.trim()
      ? data?.documents.filter(
          (row) =>
            row.demo === (section === "examples") &&
            row.title.toLowerCase().includes(query.trim().toLowerCase()),
        )
      : [];
  const [action, setAction] = useState<Action | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const focusSearch = useRef(false);
  useLayoutEffect(() => {
    if (!action && focusSearch.current) {
      focusSearch.current = false;
      searchInput.current?.focus();
    }
  }, [action]);
  const filtered = query.trim() === search ? rows : undefined;
  return (
    <>
      <DialogSurface open onRequestClose={close} aria-labelledby="history-title" className="history-dialog">
        <div className="kui-dialog-content flex max-h-[85dvh] flex-col gap-4">
          <header className="flex items-center justify-between gap-2">
            <h2 id="history-title" className="font-serif text-xl">
              История диалогов
            </h2>
            <Button size="icon" variant="ghost" aria-label="Закрыть историю" onClick={close}>
              <CloseIcon />
            </Button>
          </header>
          <Tabs
            label="История по разделам"
            value={section}
            onChange={choose}
            items={[
              { value: "personal", label: "Мои" },
              { value: "examples", label: "Примеры" },
              { value: "legacy", label: "Архив" },
            ]}
          />
          <label className="history-search kui-group flex items-center gap-2 px-3 py-2">
            <SearchIcon className="shrink-0" size={16} />
            <Input
              embedded
              type="search"
              ref={searchInput}
              data-kui-initial=""
              aria-label="Поиск по названию"
              maxLength={120}
              placeholder={section === "legacy" ? "Найти старый диалог" : "Найти диалог или файл"}
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {loadError && (
            <Button variant="ghost" onClick={refresh}>
              История недоступна · Повторить
            </Button>
          )}
          {!filtered && !loadError && <p role="status">Загружаю диалоги…</p>}
          {!!files?.length && (
            <div className="max-h-40 overflow-auto">
              {files.map((file) => (
                <Link
                  key={file.id}
                  className="flex items-center gap-2 rounded-md p-2 text-sm hover:bg-muted"
                  href={`/documents/${file.id}`}
                  onClick={close}
                >
                  <FileText size={16} />
                  <span className="truncate">{file.title}</span>
                </Link>
              ))}
            </div>
          )}
          {!files?.length && filtered?.length === 0 && (
            <p className="py-5 text-center text-sm text-muted-foreground">
              {search
                ? "Диалоги не найдены"
                : section === "legacy"
                  ? "Старых диалогов нет."
                  : "Здесь появятся ваши диалоги после первого ответа."}
            </p>
          )}
          <ul className="min-h-0 flex flex-col gap-1 overflow-y-auto">
            {filtered?.map((row) => (
              <li key={row.id} className="flex items-center gap-1 rounded-lg bg-background p-1">
                <Action
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-md p-3 text-left hover:bg-muted aria-current:bg-primary/10 aria-current:text-primary"
                  aria-current={row.id === current ? true : undefined}
                  onClick={() => select(row.id)}
                >
                  <MessageSquare className="hidden size-4 shrink-0 text-primary sm:block" />
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-sm font-semibold wrap-anywhere">{row.title}</span>
                    <time className="text-xs text-muted-foreground" dateTime={row.updatedAt}>
                      {new Date(row.updatedAt).toLocaleString("ru-RU", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </time>
                  </span>
                </Action>
                {section !== "legacy" && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Переименовать «${row.title}»`}
                    onClick={() => setAction({ row, kind: "rename" })}
                  >
                    <Pencil />
                  </Button>
                )}
                <Button
                  size="icon"
                  variant="ghost"
                  data-danger=""
                  aria-label={`Удалить «${row.title}»`}
                  onClick={() => setAction({ row, kind: "delete" })}
                >
                  <DeleteIcon />
                </Button>
              </li>
            ))}
          </ul>
          {filtered && hasMore && !loadError && (
            <Button variant="ghost" disabled={loading} onClick={more}>
              Показать ещё
            </Button>
          )}
        </div>
      </DialogSurface>
      {action && (
        <HistoryEditor
          row={action.row}
          kind={action.kind}
          change={async (command) => {
            await change(command);
            if (command.kind === "rename") setQuery("");
            focusSearch.current = true;
          }}
          close={() => setAction(null)}
        />
      )}
    </>
  );
}
