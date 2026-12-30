import { StepCount } from "@/shared/ui/workspace";

import { DialogSurface } from "@/shared/ui/dialog";
import { createPortal } from "react-dom";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/shared/ui/button";

export function useTour() {
  const [step, go] = useState(() =>
    typeof window !== "undefined" && new URLSearchParams(location.search).has("tour") ? 1 : -1,
  );
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.has("tour")) {
      params.delete("tour");
      history.replaceState(history.state, "", location.pathname + (params.size ? "?" + params : ""));
    }
  }, []);
  return { step, go, close: () => go(-1) };
}

type Props = {
  step: number;
  go: (step: number) => void;
  close: () => void;
  cloud: boolean;
  example?: () => void;
};
export function Tour({ step, go, close, cloud, example }: Props) {
  const ring = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const [hasQuote, setQuote] = useState(false);
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (
      step < 0 &&
      wasOpen.current &&
      document.activeElement === document.body &&
      !window.matchMedia("(pointer: coarse)").matches
    )
      document.querySelector<HTMLTextAreaElement>(".ask-box textarea")?.focus({ preventScroll: true });
    wasOpen.current = step >= 0;
  }, [step]);
  useLayoutEffect(() => {
    if (step < 1) return;
    const popup = panel.current,
      focus = ring.current;
    if (!popup || !focus) return;
    const quote = document.querySelector<HTMLElement>(".quote-card");
    setQuote(!!quote);
    const target =
      document.querySelector<HTMLElement>(
        step === 1
          ? "[data-document-scope]"
          : step === 2
            ? ".ask-box"
            : quote
              ? ".quote-card"
              : ".demo-examples button",
      ) ?? document.querySelector<HTMLElement>(".ask-box");
    if (!target) return;
    target.scrollIntoView({ block: "nearest", behavior: "instant" });
    const position = () => {
      const r = target.getBoundingClientRect();
      const w = innerWidth,
        h = innerHeight;
      const pad = 4;
      const width = Math.min(w - 8, r.width + pad * 2);
      const x = Math.max(4, Math.min(w - width - 4, r.left - pad));
      const y = Math.max(4, r.top - pad);
      const height = Math.max(0, Math.min(h - y - 4, r.height + pad * 2));
      Object.assign(focus.style, {
        width: width + "px",
        height: height + "px",
        transform: "translate(" + x + "px," + y + "px)",
        opacity: "1",
      });
      const left = Math.max(12, Math.min(w - popup.offsetWidth - 12, x + width - popup.offsetWidth));
      const above = y - popup.offsetHeight - 16;
      const top = above >= 10 ? above : Math.max(8, Math.min(h - popup.offsetHeight - 10, y + height + 16));
      Object.assign(popup.style, { left: left + "px", top: top + "px" });
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(target);
    observer.observe(popup);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [step]);
  const title =
    step === 1 ? "Выберите документы" : step === 2 ? "Задайте вопрос по документам" : "Проверьте источник";
  const text =
    step === 1
      ? "Можно искать во всех документах или ограничить поиск выбранными файлами."
      : step === 2
        ? cloud
          ? "В режиме «Авто» у вас 5 вопросов к ИИ в день. Нажмите на счётчик, чтобы узнать, когда обновится лимит."
          : "Введите вопрос и выберите режим ответа. «Демо» ищет фрагменты в документах локально."
        : hasQuote
          ? "Нажмите на цитату под ответом. Откроется оригинал с подсвеченным фрагментом."
          : example
            ? "Попробуйте пример про результаты анализов. Под ответом нажмите на цитату, чтобы сверить её с оригиналом. Пример не тратит квоту ИИ."
            : "Под ответом с источниками нажмите на цитату. Откроется документ с подсвеченным фрагментом.";
  if (step < 0 || typeof document === "undefined") return null;
  return createPortal(
    <>
      <div aria-hidden className="tour-focus" ref={ring} />
      <DialogSurface
        open
        placement="custom"
        onRequestClose={close}
        dialogRef={panel}
        className="quota-panel tour-panel"
        aria-label="Знакомство с Контекстом"
      >
        <div className="quota-row">
          <StepCount index={step - 1} total={3} />
          <Button variant="ghost" size="sm" onClick={close}>
            Пропустить
          </Button>
        </div>
        <div aria-live="polite">
          <strong>{title}</strong>
          <p>{text}</p>
        </div>
        <div className="quota-row">
          {step > 1 ? (
            <Button variant="ghost" onClick={() => go(step - 1)}>
              ← Назад
            </Button>
          ) : (
            <span />
          )}
          <Button
            onClick={() => {
              if (step < 3) go(step + 1);
              else {
                close();
                if (!hasQuote) example?.();
              }
            }}
          >
            {step < 3 ? "Далее →" : !hasQuote && example ? "Открыть пример" : "Готово"}
          </Button>
        </div>
      </DialogSurface>
    </>,
    document.body,
  );
}
