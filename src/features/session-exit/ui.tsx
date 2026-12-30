import { LogOut } from "lucide-react";
import { Dialog, ConfirmDialog } from "@/shared/ui/dialog";
import { Button } from "@/shared/ui/button";

export type Destination = "login" | "account";
export const exitError =
  "Не удалось подтвердить выход. Сессия может оставаться активной. Проверьте соединение и повторите попытку.";

export function ExitPrompt({
  destination,
  error,
  cancel,
  confirm,
  done,
}: {
  destination: Destination;
  error?: string | null;
  cancel: () => void;
  confirm: () => Promise<boolean>;
  done: () => void;
}) {
  const account = destination === "account";
  return (
    <ConfirmDialog
      open
      icon={<LogOut />}
      tone="destructive"
      title={account ? "Завершить демо и перейти ко входу?" : "Выйти из демо?"}
      confirmLabel={account ? "Завершить демо" : "Выйти из демо"}
      pendingLabel="Завершаем сеанс…"
      errorLabel={error ?? exitError}
      onRequestClose={cancel}
      onConfirm={confirm}
      onConfirmed={done}
    >
      После выхода вы потеряете доступ к файлам и диалогам этого демо.
      {account
        ? " Они не перенесутся в личный аккаунт."
        : " При следующем входе в демо откроется новая сессия."}
    </ConfirmDialog>
  );
}

export function DemoPanel({
  accountLogin,
  startTour,
  close,
  request,
}: {
  accountLogin: boolean;
  startTour?: () => void;
  close: () => void;
  request: (destination: Destination) => void;
}) {
  return (
    <Dialog open title="Деморежим" className="demo-dialog" onRequestClose={close}>
      <p>
        Доступ действует 24 часа с момента входа. После этого временный аккаунт, файлы и диалоги удаляются при
        очередной очистке.
      </p>
      <p>
        В режиме «Демо» ответ составляется из найденных фрагментов. При облачной обработке текст документов и
        вопросы могут передаваться провайдеру.
      </p>
      <strong>Используйте только тестовые данные.</strong>
      <div className="demo-actions">
        {startTour && (
          <Button
            variant={accountLogin ? "outline" : "default"}
            type="button"
            onClick={() => {
              close();
              startTour();
            }}
          >
            Как это работает
          </Button>
        )}
        {accountLogin && <Button onClick={() => request("account")}>Войти в аккаунт</Button>}
        <Button variant="ghost" data-danger="" onClick={() => request("login")}>
          <LogOut />
          Выйти из демо
        </Button>
      </div>
    </Dialog>
  );
}
