import { ConfirmDialog, FileName } from "@/shared/ui/dialog";
import { DeleteIcon } from "@/shared/ui/icons";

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
  return (
    <ConfirmDialog
      open
      title="Удалить документ?"
      icon={<DeleteIcon />}
      confirmLabel="Удалить"
      pendingLabel="Удаляю…"
      errorLabel="Не удалось удалить документ. Повторите попытку."
      onRequestClose={cancel}
      onConfirm={() => remove(row.id)}
      onConfirmed={removed}
    >
      <FileName name={row.title} />
      Файл и его фрагменты будут удалены. Ответы в чатах сохранятся, но ссылки на файл перестанут открываться.
    </ConfirmDialog>
  );
}
