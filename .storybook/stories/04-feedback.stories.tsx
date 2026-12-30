import { Tooltip, Popover, Toast } from "@/shared/ui/feedback";
import "../../apps/browser/workspace.css";
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Button } from "@/shared/ui/button";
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
function RecoveryNotice() {
  const [failed, setFailed] = useState(true);
  return failed ? (
    <Alert
      tone="error"
      actions={
        <>
          <Button variant="outline" onClick={() => setFailed(false)}>
            Повторить загрузку
          </Button>
          <Button variant="ghost" onClick={() => setFailed(false)}>
            Позже
          </Button>
        </>
      }
    >
      <AlertTitle>Не удалось загрузить документ</AlertTitle>
      <AlertDescription>Проверьте соединение и повторите попытку.</AlertDescription>
    </Alert>
  ) : (
    <Button variant="outline" onClick={() => setFailed(true)}>
      Показать ошибку
    </Button>
  );
}
export const RetryNotice: Story = {
  name: "Ошибка с двумя действиями",
  render: () => <RecoveryNotice />,
};
export const Inline: Story = {
  name: "Сообщения в форме",
  render: () => (
    <div className="catalog-stack">
      <Alert icon={<Info />}>
        <AlertTitle>Демо-режим</AlertTitle>
        <AlertDescription>Ответ строится по найденным фрагментам.</AlertDescription>
      </Alert>
      <Alert tone="error" icon={<CircleAlert />}>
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
          variant="ghost"
          data-danger=""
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

function StatusDemo({ product, dark }: { product: "Web" | "Server"; dark: boolean }) {
  const [state, set] = useState<"error" | "loading" | "success">("error");
  const local = product === "Web";
  return (
    <section
      aria-label={product}
      className={`catalog-panel catalog-actions ${local ? "web frame" : ""} ${dark ? "dark" : ""}`}
    >
      <h2>{product}</h2>
      <Alert tone="info">
        <AlertTitle>Памятка пациента.pdf</AlertTitle>
        <AlertDescription>
          {local ? "Файл хранится на этом устройстве." : "Файл доступен в вашем аккаунте."}
        </AlertDescription>
      </Alert>
      <Toast tone={state}>
        <AlertTitle>
          {state === "error"
            ? "Не удалось открыть PDF"
            : state === "loading"
              ? "Открываем PDF…"
              : "Документ открыт"}
        </AlertTitle>
        {state === "error" && <AlertDescription>Повторите попытку.</AlertDescription>}
      </Toast>
      <div className="catalog-row">
        <Button
          busy={state === "loading"}
          onClick={async () => {
            if (state === "success") {
              set("error");
              return;
            }
            set("loading");
            await new Promise((resolve) => setTimeout(resolve, 900));
            set("success");
          }}
        >
          {state === "success" ? "Сначала" : state === "loading" ? "Открываем…" : "Повторить"}
        </Button>
      </div>
    </section>
  );
}

export const FeedbackParity: Story = {
  name: "Уведомления Web и Server",
  render: (_, context) => (
    <div className="catalog-stack">
      <p className="catalog-note">
        В этом примере повторная попытка завершается успешно. Файлы и сеть не используются.
      </p>
      <div className="catalog-grid">
        {(["Web", "Server"] as const).map((product) => (
          <StatusDemo key={product} product={product} dark={context.globals.theme === "dark"} />
        ))}
      </div>
    </div>
  ),
};
function StorageHelp() {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="catalog-stack">
      <div className="catalog-row">
        <Tooltip
          text="Как хранится документ"
          trigger={
            <Button
              aria-label="Сведения о хранении"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
              variant="outline"
              size="icon"
            >
              <Info />
            </Button>
          }
        />
        <Popover
          label="Хранение файлов"
          placement="bottom-start"
          trigger={<Button variant="outline">О хранении файлов</Button>}
        >
          <div className="catalog-stack">
            <strong>Хранение файлов</strong>
            <p>В Web документы остаются в браузере. В Server их можно открыть из аккаунта.</p>
            <Button data-kui-dismiss="">Понятно</Button>
          </div>
        </Popover>
      </div>
      {expanded && (
        <Alert>
          <AlertTitle>Локальное хранение</AlertTitle>
          <AlertDescription>
            Если очистить данные сайта, сохранённые в Web документы будут удалены.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

export const Help: Story = {
  name: "Подсказка и подробности",
  render: () => <StorageHelp />,
};
