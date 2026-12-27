import { useEffect, useRef, useState } from "react";
import { FileText, MessageSquare, Pencil, Search, Trash2, X } from "lucide-react";
import { Button } from "@/shared/ui/context/button";
import Link from "next/link";
import { useResource } from "@/shared/lib/use-resource";
import { useHistory } from "../model/use-history";
import { documentList, documentKeys } from "@/entities/document";
import { type ChatSummary } from "@/entities/chat";

type Props = {
  renamed: (title: string) => void;
  current: string;
  busy: boolean;
  select: (id: string | null) => void;
};

type Action = { row: ChatSummary; kind: "rename" | "delete" };

export function HistoryDialog({
  initial,
  renamed,
  current,
  select,
  close,
}: Omit<Props, "busy"> & { initial: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState(initial.trim());
  const { rows, refresh, hasMore, loading, more, error: loadError } = useHistory(search);
  const [query, setQuery] = useState(initial);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 200);
    return () => clearTimeout(timer);
  }, [query]);
  const { data } = useResource(documentKeys.list, documentList, "Файлы недоступны");
  const files = query.trim()
    ? data?.documents.filter((row) => row.title.toLowerCase().includes(query.trim().toLowerCase()))
    : [];
  const [action, setAction] = useState<Action | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function submit(data: FormData) {
    if (!action || saving) return;
    const { row, kind } = action;
    const title = String(data.get("title") ?? "").trim();
    if (kind === "rename" && !title) return setError("Введите название диалога");
    setSaving(true);
    setError("");
    try {
      const response = await fetch(
        "/api/chats/" + encodeURIComponent(row.id),
        kind === "delete"
          ? { method: "DELETE" }
          : {
              method: "PATCH",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ title }),
            },
      );
      if (!response.ok) throw new Error();
      refresh();
      if (kind === "delete") {
        if (row.id === current) select(null);
      } else {
        if (row.id === current) renamed(title);
        setQuery("");
      }
      setAction(null);
    } catch {
      setError("Изменения не сохранены. Попробуйте ещё раз.");
    } finally {
      setSaving(false);
    }
  }

  const filtered = query.trim() === search ? rows : undefined;
  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) close();
      }}
      aria-labelledby="history-title"
      className="fixed inset-0 m-auto w-[min(34rem,94vw)] rounded-lg border border-border bg-card text-foreground shadow-xl backdrop:bg-black/40"
    >
      <div className="flex max-h-[85dvh] flex-col gap-4 p-4 sm:p-6">
        <header className="flex items-center justify-between gap-2">
          <h2 id="history-title" className="font-serif text-xl">
            История диалогов
          </h2>
          <Button size="icon" variant="ghost" disabled={saving} aria-label="Закрыть историю" onClick={close}>
            <X />
          </Button>
        </header>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {action ? (
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submit(new FormData(event.currentTarget));
            }}
          >
            {action.kind === "rename" ? (
              <label className="text-sm">
                Название диалога
                <input
                  autoFocus
                  required
                  maxLength={120}
                  name="title"
                  defaultValue={action.row.title}
                  className="mt-2 block w-full rounded-md border border-border bg-background px-3 py-2 text-base"
                />
              </label>
            ) : (
              <p className="wrap-anywhere">
                Удалить диалог «{action.row.title}» со всеми сообщениями? Документы останутся.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                disabled={saving}
                variant="ghost"
                onClick={() => {
                  setAction(null);
                  setError("");
                }}
              >
                Отмена
              </Button>
              <Button
                type="submit"
                disabled={saving}
                variant={action.kind === "delete" ? "destructive" : "default"}
              >
                {action.kind === "delete" ? "Удалить" : "Сохранить"}
              </Button>
            </div>
          </form>
        ) : (
          <>
            <label className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 focus-within:ring-2 focus-within:ring-primary">
              <Search className="shrink-0" size={16} />
              <input
                className="min-w-0 flex-1 outline-none"
                type="search"
                aria-label="Поиск по названию"
                maxLength={120}
                placeholder="Найти диалог или файл"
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
            {!filtered && !error && !loadError && <p role="status">Загружаю диалоги…</p>}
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
                {search ? "Диалоги не найдены" : "Здесь появятся ваши диалоги после первого ответа."}
              </p>
            )}
            <ul className="min-h-0 flex flex-col gap-1 overflow-y-auto">
              {filtered?.map((row) => (
                <li key={row.id} className="flex items-center gap-1 rounded-lg bg-background p-1">
                  <button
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
                  </button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Переименовать «${row.title}»`}
                    onClick={() => setAction({ row, kind: "rename" })}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Удалить «${row.title}»`}
                    onClick={() => setAction({ row, kind: "delete" })}
                  >
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
            {filtered && hasMore && !loadError && (
              <Button variant="ghost" disabled={loading} onClick={more}>
                Показать ещё
              </Button>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
