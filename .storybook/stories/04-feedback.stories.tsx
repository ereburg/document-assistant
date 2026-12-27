import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Button } from "@/shared/ui/context/button";
import { Alert, AlertTitle, AlertDescription } from "@/shared/ui/context/alert";
import { Toaster, createToastManager } from "@/shared/ui/toast";
import { CircleAlert, Info } from "lucide-react";
import { DeleteConfirmation } from "@/features/document-controls/ui/delete-document";

export default { title: "Компоненты/Обратная связь" } satisfies Meta;
type Story = StoryObj;
function Notices() {
  const [manager] = useState(() => createToastManager());
  return (
    <Toaster toastManager={manager}>
      <div className="catalog-stack">
        <p className="catalog-note">
          Добавьте несколько уведомлений, наведите курсор или закройте карточку свайпом.
        </p>
        <div className="catalog-row">
          {(
            [
              ["success", "Успех", "Файл загружен", "Памятка.pdf отправлена на индексацию"],
              ["error", "Ошибка", "Не удалось загрузить файл", "Проверьте размер документа."],
              ["info", "Подсказка", "Доступен оригинал", "Откройте источник в ответе."],
              ["warning", "Предупреждение", "Остался один запрос", "Лимит обновится завтра."],
            ] as const
          ).map(([type, label, title, description]) => (
            <Button key={type} variant="outline" onClick={() => manager.add({ type, title, description })}>
              {label}
            </Button>
          ))}
        </div>
      </div>
    </Toaster>
  );
}
export const Toasts: Story = { name: "Уведомления", render: () => <Notices /> };
export const Inline: Story = {
  name: "Сообщения в форме",
  render: () => (
    <div className="catalog-stack">
      <Alert>
        <Info />
        <AlertTitle>Демо-режим</AlertTitle>
        <AlertDescription>Ответ строится по найденным фрагментам.</AlertDescription>
      </Alert>
      <Alert variant="destructive">
        <CircleAlert />
        <AlertTitle>Документ недоступен</AlertTitle>
        <AlertDescription>Обновите список документов.</AlertDescription>
      </Alert>
    </div>
  ),
};
function Confirm({ failed }: { failed: boolean }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  return (
    <div className="catalog-stack">
      <p className="catalog-note">Пример работает в памяти. Запрос удаления не отправляется.</p>
      <div className="catalog-row">
        <Button
          variant="outline"
          onClick={() => {
            setDone(false);
            setOpen(true);
          }}
        >
          Удалить документ
        </Button>
        {done && <span role="status">Удаление подтверждено</span>}
      </div>
      {open && (
        <DeleteConfirmation
          row={{ id: "preview", title: "Регламент_приёма_на_следующий_календарный_год.pdf" }}
          cancel={() => setOpen(false)}
          removed={() => {
            setOpen(false);
            setDone(true);
          }}
          remove={async () => !failed}
        />
      )}
    </div>
  );
}
export const Dialog: Story = { name: "Подтверждение удаления", render: () => <Confirm failed={false} /> };
export const Failure: Story = { name: "Неудачное удаление", render: () => <Confirm failed /> };
