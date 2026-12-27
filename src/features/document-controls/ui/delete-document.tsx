import { useEffect, useRef, useState } from "react";
import { Button } from "@/shared/ui/context/button";

type Props = {
  row: { id: string; title: string };
  cancel: () => void;
  removed: () => void;
};

async function removeDocument(id: string) {
  const result = await fetch("/api/documents/" + id, {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id }),
  });
  return result.ok || result.status === 404;
}

export function DeleteDocument(props: Props) {
  return <DeleteConfirmation {...props} remove={removeDocument} />;
}

export function DeleteConfirmation({
  row,
  cancel,
  removed,
  remove,
}: Props & { remove: (id: string) => Promise<boolean> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  function dismiss() {
    if (busy) return;
    dialog.current?.close();
    cancel();
  }

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      if (!(await remove(row.id))) throw new Error();
      dialog.current?.close();
      removed();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      aria-labelledby="delete-title"
      aria-describedby="delete-description"
      className="fixed inset-0 m-auto w-[min(26rem,92vw)] floating-surface p-5"
    >
      <h2 id="delete-title" className="text-xl">
        Удалить документ?
      </h2>
      <p id="delete-description" className="my-4 text-sm leading-6 text-muted-foreground">
        <strong className="mb-2 block font-semibold text-foreground wrap-anywhere">{row.title}</strong>
        Файл и его фрагменты будут удалены. Ответы в чатах сохранятся, но ссылки на файл перестанут
        открываться.
      </p>
      {failed && (
        <p role="alert" className="mb-3 text-sm text-destructive">
          Не удалось удалить документ. Повторите попытку.
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={dismiss}>
          Отмена
        </Button>
        <Button variant="destructive" disabled={busy} onClick={confirm}>
          {busy ? "Удаляю…" : failed ? "Повторить" : "Удалить"}
        </Button>
      </div>
    </dialog>
  );
}
