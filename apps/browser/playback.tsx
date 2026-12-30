import { Switch } from "@context/ui/fields";
import { Action, Button } from "@context/ui/button";
import { StopIcon } from "@context/ui/icons";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ChevronsRight } from "lucide-react";
import { Dialog } from "@context/ui/dialog";
import { MessageHeading } from "./controls";
import type { Turn } from "./model";

const key = "context-demo";
export function useDemoMode() {
  const [enabled, setEnabled] = useState(() => {
    const param = new URL(location.href).searchParams.get("demo");
    if (param !== null) return param === "1";
    try {
      return localStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  });
  function change(value: boolean) {
    setEnabled(value);
    const url = new URL(location.href);
    if (url.searchParams.has("demo")) {
      url.searchParams.delete("demo");
      history.replaceState(history.state, "", url);
    }
    try {
      if (value) localStorage.setItem(key, "1");
      else localStorage.removeItem(key);
    } catch {
      // The switch still works for the open page in private browsing.
    }
  }
  return { enabled, change };
}

export function PreferencesDialog({
  enabled,
  change,
  close,
}: {
  enabled: boolean;
  change: (enabled: boolean) => void;
  close: () => void;
}) {
  return (
    <Dialog
      open
      title="Настройки"
      className="preferences"
      closeLabel="Закрыть настройки"
      onRequestClose={close}
    >
      <label className="demo-switch" htmlFor="demo-mode">
        Показывать ответ постепенно
        <Switch
          id="demo-mode"
          checked={enabled}
          aria-describedby="demo-help"
          onChange={(event) => change(event.currentTarget.checked)}
        />
      </label>
      <p id="demo-help">
        Поиск работает на устройстве. Готовый ответ появляется по частям за 2–3 секунды. Эта настройка не
        влияет на поиск и выбор документов.
      </p>
      <Button className="primary" onClick={close}>
        Готово
      </Button>
    </Dialog>
  );
}

// The result is already available. Only its presentation is delayed.
export function AnswerPlayback({
  turn,
  finish,
  cancel,
  speed = 1,
  fail = false,
}: {
  turn: Turn;
  finish: () => void;
  cancel: () => void;
  speed?: number;
  fail?: boolean;
}) {
  const [elapsed, tick] = useState(0);
  const completed = useRef(false);
  const text = [turn.source, ...(turn.additionalSources ?? [])].map((s) => s?.hit.quote).join("\n");
  const duration = text ? 2900 : 1550;
  function settle(action: () => void) {
    if (completed.current) return;
    completed.current = true;
    action();
  }
  const done = useEffectEvent(() => settle(finish));
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const start = performance.now();
    const id = setInterval(() => {
      const now = (performance.now() - start) * speed;
      if (motion.matches || now >= duration) {
        clearInterval(id);
        done();
      } else tick(now);
    }, 50);
    return () => clearInterval(id);
  }, [speed, duration]);
  const streaming = !fail && text && elapsed >= 1650;
  const label = elapsed < 850 ? "Ищу в документах…" : text ? "Проверяю источники…" : "Проверяю совпадения…";
  const words = text.match(/\S+\s*/gu) ?? [];
  const count = Math.max(1, Math.ceil((words.length * (elapsed - 1650)) / 1250));
  return (
    <div className="message playing">
      <MessageHeading question={turn.question} />
      {streaming ? (
        <div aria-hidden="true" className="answer streaming">
          {words.slice(0, count).join("")}
        </div>
      ) : (
        <div className="demo-phase" role="status">
          <span aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          {label}
        </div>
      )}
      <div className="playback-actions">
        <Action onClick={() => settle(finish)}>
          <ChevronsRight />
          Показать сразу
        </Action>
        <Action onClick={() => settle(cancel)}>
          <StopIcon />
          Отменить
        </Action>
      </div>
    </div>
  );
}
