import { usePersonalKeys } from "@/entities/session";
import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/shared/ui/button";
import { countdown, quotaLimit, type Limit, type Quota } from "../model/quota";

const media = "(max-width: 639px)";
function subscribe(fn: () => void) {
  const query = matchMedia(media);
  query.addEventListener("change", fn);
  return () => query.removeEventListener("change", fn);
}
function useTime(reset: string) {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  return countdown(reset, now);
}
export function Segments({ quota: q }: { quota: Quota }) {
  return (
    <span aria-hidden className="quota-segments">
      {Array.from({ length: q.limit }, (_, i) => (
        <i key={i} data-filled={i < q.remaining} />
      ))}
    </span>
  );
}
const titles = {
  personal: "Вопросы к ИИ закончились",
  daily: "Общий лимит ИИ исчерпан",
  minute: "Слишком много запросов",
  pending: "Ответы ещё готовятся",
  offline: "Модель временно недоступна",
};
export function QuotaBody({
  quota: q,
  reason,
  onDemo,
  onClose,
}: {
  quota: Quota;
  reason?: Limit;
  onDemo: () => void;
  onClose: () => void;
}) {
  const personalKeys = usePersonalKeys();
  const time = useTime(q.resetsAt);
  const detail = {
    personal:
      "Через " +
      time +
      " снова будет " +
      q.limit +
      " вопросов. Пока можно искать ответы в тексте документов. История сохранится.",
    daily:
      "Ваш остаток — " +
      q.remaining +
      " из " +
      q.limit +
      ". Общий лимит обновится через " +
      time +
      ". Пока можно искать ответы в документах.",
    minute: "Повторите через минуту или продолжите поиск по документам локально.",
    pending: "Дождитесь ответов в других вкладках или продолжите поиск в деморежиме.",
    offline: "Вопрос не списан. Попробуйте позже или продолжите поиск в тексте документов.",
  };
  return (
    <>
      <div className="quota-row">
        <strong>{reason ? titles[reason] : "Вопросы к ИИ"}</strong>
        <Button type="button" size="icon-sm" variant="ghost" aria-label="Закрыть" onClick={onClose}>
          <X />
        </Button>
      </div>
      {reason ? (
        <>
          <p>{detail[reason]}</p>
          <Button type="button" className="w-full" onClick={onDemo}>
            Продолжить в деморежиме
          </Button>
        </>
      ) : (
        <>
          <Segments quota={q} />
          <div className="quota-row">
            <b>
              Осталось {q.remaining} из {q.limit}
            </b>
            <small>До сброса {time}</small>
          </div>
          <p>
            Учитываем только полученные ответы. При ошибке модели вопрос не списывается.
            {q.pending > 0 && " Сейчас готовится ответ."}
          </p>
        </>
      )}
      {personalKeys && (
        <a className="quota-link" href="/profile?keys=1">
          Подключить свой ключ →
        </a>
      )}
    </>
  );
}
type Props = { quota: Quota; onDemo: () => void; reason?: Limit; onClose: () => void };
export function LimitDialog(props: Props) {
  return (
    <Dialog.Root
      open={!!props.reason}
      onOpenChange={(v) => {
        if (!v) props.onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="quota-shade" />
        <Dialog.Popup className="quota-panel quota-modal">
          <Dialog.Title className="sr-only">Доступ к ИИ</Dialog.Title>
          <QuotaBody {...props} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function QuotaChip({ quota: q, onDemo }: { quota: Quota; onDemo: () => void }) {
  const [open, set] = useState(false);
  const mobile = useSyncExternalStore(
    subscribe,
    () => matchMedia(media).matches,
    () => false,
  );
  const chip = (
    <button
      type="button"
      aria-label={`Вопросы к ИИ: осталось ${q.remaining}${mobile ? "/" : " из "}${q.limit}`}
      className="quota-chip"
      data-low={q.remaining < 3}
      data-empty={!q.remaining}
    >
      <Segments quota={q} />
      <span aria-live="polite">
        {q.remaining}
        {mobile ? "/" : " из "}
        {q.limit}
      </span>
    </button>
  );
  const body = (
    <QuotaBody
      quota={q}
      reason={quotaLimit(q)}
      onClose={() => set(false)}
      onDemo={() => {
        set(false);
        onDemo();
      }}
    />
  );
  if (mobile)
    return (
      <Dialog.Root open={open} onOpenChange={set}>
        <Dialog.Trigger render={chip} />
        <Dialog.Portal>
          <Dialog.Backdrop className="quota-shade" />
          <Dialog.Popup className="quota-panel quota-modal">
            <Dialog.Title className="sr-only">Вопросы к ИИ</Dialog.Title>
            {body}
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    );
  return (
    <Popover.Root open={open} onOpenChange={set}>
      <Popover.Trigger render={chip} />
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={12} className="quota-layer">
          <Popover.Popup className="quota-panel">
            <Popover.Title className="sr-only">Вопросы к ИИ</Popover.Title>
            {body}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
