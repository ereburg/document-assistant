import { Dialog } from "@base-ui/react/dialog";
import { Check, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/shared/ui/button";

const seen = "context-intro-v1";
export function useTour(demo: boolean) {
  const [step, go] = useState(() => {
    if (typeof window === "undefined") return -1;
    if (new URLSearchParams(location.search).has("tour")) return 1;
    return demo && sessionStorage.getItem("demo-intro") && !localStorage.getItem(seen) ? 0 : -1;
  });
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.has("tour")) {
      params.delete("tour");
      history.replaceState(history.state, "", location.pathname + (params.size ? "?" + params : ""));
    } else if (demo && sessionStorage.getItem("demo-intro")) {
      sessionStorage.removeItem("demo-intro");
    }
  }, [demo]);
  function close() {
    if (demo) localStorage.setItem(seen, "1");
    go(-1);
  }
  return { step, go, close };
}

export function Intro({ cloud, close, start }: { cloud: boolean; close: () => void; start: () => void }) {
  return (
    <>
      <div className="quota-row">
        <strong>Добро пожаловать в Контекст</strong>
        <Button size="icon-sm" variant="ghost" aria-label="Закрыть" onClick={close}>
          <X />
        </Button>
      </div>
      <p>Попробуйте найти ответ и сверить его с оригиналом документа.</p>
      <ul>
        {[
          cloud ? "5 вопросов к ИИ в день" : "Локальный поиск по тексту",
          "6 примеров документов",
          "24 часа доступа к истории",
        ].map((label) => (
          <li key={label} className="flex items-center gap-3 py-1.5">
            <Check size={16} className="text-primary" />
            {label}
          </li>
        ))}
      </ul>
      <p className="quota-rule">
        {cloud
          ? "В режиме «Авто» вопрос, история и фрагменты документов передаются внешней модели. «Демо» работает локально."
          : "В режиме «Демо» ответы составляются из найденных фрагментов без внешней модели."}{" "}
        Используйте только тестовые данные.
      </p>
      <div className="quota-row">
        <Button variant="ghost" onClick={close}>
          Без тура
        </Button>
        <Button onClick={start}>Показать за 3 шага</Button>
      </div>
    </>
  );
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
  const panel = useRef<HTMLDivElement>(null);
  const [hasQuote, setQuote] = useState(false);
  const [mounted, setMounted] = useState(false);
  useLayoutEffect(() => {
    if (step < 1 || !mounted) return;
    const popup = panel.current,
      focus = ring.current;
    if (!popup || !focus) return;
    const quote = document.querySelector<HTMLElement>(".quote-card");
    setQuote(!!quote);
    const target =
      document.querySelector<HTMLElement>(
        step === 1
          ? '[aria-label="Выбрать документы"]'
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
  }, [mounted, step]);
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
  return (
    <Dialog.Root
      open={step >= 0}
      onOpenChange={(v) => {
        if (!v) close();
      }}
      onOpenChangeComplete={setMounted}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={step > 0 ? "tour-clear" : "quota-shade"} />
        {step > 0 && <div aria-hidden className="tour-focus" ref={ring} />}
        <Dialog.Popup
          ref={panel}
          className={step > 0 ? "quota-panel tour-panel" : "quota-panel quota-modal quota-intro"}
          finalFocus={() =>
            document.activeElement === document.body || panel.current?.contains(document.activeElement)
              ? document.querySelector<HTMLTextAreaElement>(".ask-box textarea")
              : false
          }
        >
          <Dialog.Title className="sr-only">
            {step > 0 ? "Знакомство с Контекстом" : "Добро пожаловать в Контекст"}
          </Dialog.Title>
          {step === 0 ? (
            <Intro cloud={cloud} close={close} start={() => go(1)} />
          ) : step > 0 ? (
            <>
              <div className="quota-row">
                <b>ЗНАКОМСТВО · {step} ИЗ 3</b>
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
            </>
          ) : null}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
