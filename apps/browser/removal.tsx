import { useState } from "react";
import { message } from "./storage";
import { ConfirmDialog, FileName, type ConfirmDialogProps } from "@context/ui/dialog";
import { DeleteIcon } from "@context/ui/icons";
import { RotateCcw } from "lucide-react";
import type { DocumentItem } from "./model";

export function StorageConfirmation({ onConfirm, ...props }: Omit<ConfirmDialogProps, "errorLabel">) {
  const [error, setError] = useState("");
  return (
    <ConfirmDialog
      {...props}
      errorLabel={error}
      onConfirm={async () => {
        try {
          return await onConfirm();
        } catch (cause) {
          setError(message(cause));
          return false;
        }
      }}
    />
  );
}

export function Removal({
  target,
  remove,
  close,
}: {
  target: DocumentItem | "all" | "examples";
  remove: () => Promise<void> | void;
  close: () => void;
}) {
  const reset = target === "examples";
  return (
    <StorageConfirmation
      open
      title={
        target === "all" ? "Удалить документы и диалоги?" : reset ? "Сбросить примеры?" : "Удалить документ?"
      }
      icon={reset ? <RotateCcw /> : <DeleteIcon />}
      confirmLabel={reset ? "Сбросить" : "Удалить"}
      pendingLabel={reset ? "Сбрасываю…" : "Удаляю…"}
      onRequestClose={close}
      onConfirmed={close}
      onConfirm={remove}
    >
      {typeof target === "object" && <FileName name={target.file.name} />}
      {target === "all"
        ? "Свои PDF, примеры, все диалоги и настройки будут удалены. Ресурсы для работы без сети останутся."
        : reset
          ? "Удалятся примеры, их диалоги и ссылки на них в старых ответах. Ваши PDF, их текст и личная история сохранятся. Примеры можно открыть заново."
          : "Файл и связанные ответы будут удалены. Диалоги без ответов исчезнут из истории."}{" "}
      Отменить удаление нельзя.
    </StorageConfirmation>
  );
}
