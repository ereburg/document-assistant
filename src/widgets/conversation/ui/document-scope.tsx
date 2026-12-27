import { useEffect, useRef, useState } from "react";
import { ChevronDown, Folders, X } from "lucide-react";
import { documentLabel, documentList, documentKeys } from "@/entities/document";
import { Button } from "@/shared/ui/button";
import { useResource } from "@/shared/lib/use-resource";
import { ResourceError } from "@/shared/ui/context/resource-error";

export type Scope = { ids: string[]; change: (ids: string[]) => void };

export function DocumentScope({ ids, change, busy }: Scope & { busy: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="sm"
        type="button"
        variant="ghost"
        disabled={busy}
        aria-label="Выбрать документы"
        onClick={() => setOpen(true)}
      >
        <Folders />
        <span className="hidden min-[380px]:inline max-sm:text-xs">
          {ids.length ? (
            "Выбрано"
          ) : (
            <>
              <span className="hidden sm:inline">Все </span>документы
            </>
          )}
        </span>
        {!!ids.length && ids.length}
        <ChevronDown />
      </Button>
      {open && <ScopeDialog ids={ids} change={change} close={() => setOpen(false)} />}
    </>
  );
}

function ScopeDialog({ ids, change, close }: Scope & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(ids);
  const { data, error, refresh } = useResource(documentKeys.list, documentList, "Не удалось получить файлы");
  const ready = data?.documents.filter((row) => row.status === "ready");
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      onCancel={close}
      aria-label="Область поиска"
      className="m-auto w-[min(94vw,28rem)] floating-surface p-5"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-xl">Искать в документах</h2>
        <Button type="button" size="icon" variant="ghost" aria-label="Закрыть" onClick={close}>
          <X />
        </Button>
      </div>
      <p className="my-3 text-sm text-muted-foreground">
        Выбор действует в этом диалоге. Без отметок поиск идёт по всем готовым файлам.
      </p>
      {error && <ResourceError message={error} retry={refresh} />}
      {!data && !error && <p role="status">Загружаю…</p>}
      {ready?.length === 0 && <p>Пока нет готовых документов.</p>}
      {ready && draft.some((id) => !ready.some((row) => row.id === id)) && (
        <p role="status">Часть файлов недоступна. Выберите заново.</p>
      )}
      <div className="max-h-[45dvh] overflow-auto">
        {ready?.map((row) => (
          <label
            key={row.id}
            className="flex cursor-pointer items-center gap-3 rounded-lg p-2 text-sm wrap-anywhere hover:bg-muted"
          >
            <input
              className="size-4 shrink-0 accent-primary"
              type="checkbox"
              checked={draft.includes(row.id)}
              onChange={(event) =>
                setDraft(event.target.checked ? [...draft, row.id] : draft.filter((id) => id !== row.id))
              }
            />
            {documentLabel(row.title, row.demo)}
          </label>
        ))}
      </div>
      <div className="mt-4 flex justify-between gap-2">
        <Button type="button" variant="ghost" onClick={() => setDraft([])}>
          Сбросить
        </Button>
        <Button
          type="button"
          disabled={!ready || draft.some((id) => !ready.some((row) => row.id === id))}
          onClick={() => {
            change(draft);
            close();
          }}
        >
          Применить
        </Button>
      </div>
    </dialog>
  );
}
