import { Alert } from "@context/ui/feedback";
import { Button } from "@context/ui/button";
import { Removal } from "../../apps/browser/removal";
import { AnswerPlayback, PreferencesDialog } from "../../apps/browser/playback";
import "../../apps/browser/playback.css";

import { ScenarioPicker } from "../../apps/browser/scenario-picker";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { Modal, Availability, Documents, Message, ready, ExampleActions } from "../../apps/browser/controls";
import { Start, Processing, Preparation } from "../../apps/browser/welcome";
import { idle, loading, failed } from "../../apps/browser/use-offline";
import "../../apps/browser/workspace.css";
import "../../apps/browser/welcome.css";
import { sample, turn, thumbnail, SourceExample } from "./source-example";
export default {
  title: "Сценарии/Контекст Web",
  decorators: [
    (Story, context) => (
      <div
        className={context.globals.theme === "dark" ? "web frame dark" : "web frame"}
        style={{ height: "auto", display: "block", padding: 4 }}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta;
export const OfflineStatus: StoryObj = {
  name: "Готовность к работе без сети",
  render: () => (
    <>
      <Availability status={ready} />
      <Availability status={loading} />
      <Availability status={failed} />
    </>
  ),
};
export const LocalAnswer: StoryObj = { name: "Локальный ответ с цитатой", render: () => <SourceExample /> };
export const NoMatch: StoryObj = {
  name: "Нет совпадений",
  render: () => <Message turn={{ question: "Какой телефон у регистратуры?" }} open={() => {}} />,
};
function List({ initial = "examples" }: { initial?: "examples" | "personal" }) {
  const [space, change] = useState(initial);
  const [examples, update] = useState([sample]);
  const [note, set] = useState("");
  const [reset, confirm] = useState(false);
  const [removed, hide] = useState(false);
  const own = { id: "mine", file: new File([], "Мой договор.pdf"), pages: [{ text: "Договор" }] };
  return (
    <>
      <Documents
        change={(group) => {
          change(group);
          set("");
        }}
        space={space}
        reset={() => confirm(true)}
        files={space === "examples" ? examples : removed ? [] : [own]}
        upload={() => {
          hide(false);
          set("Выбор PDF на устройстве");
        }}
        example={() => {
          change("examples");
          update([sample]);
          set("Пример");
        }}
        open={({ doc }) => set(doc.file.name + " · стр. " + doc.pages.length)}
        ask={(doc) => set("Вопрос по файлу · " + doc.file.name)}
        remove={() => {
          hide(true);
          set("");
        }}
      />
      {reset && (
        <Removal
          target="examples"
          close={() => confirm(false)}
          remove={() => {
            update([]);
            change("personal");
            set("");
          }}
        />
      )}
      <p role="status">{note}</p>
    </>
  );
}
export const PersonalFiles: StoryObj = {
  name: "Свои PDF и примеры",
  render: () => <List initial="personal" />,
};
export const LocalFiles: StoryObj = { name: "Библиотека и фильтр", render: () => <List /> };

function ExampleToFiles() {
  const [section, change] = useState<"personal" | "examples" | null>(null);
  if (section)
    return (
      <>
        <button onClick={() => change(null)}>Вернуться к ответу</button>
        <List initial={section} />
      </>
    );
  return (
    <>
      <SourceExample />
      <ExampleActions more={() => change("examples")} personal={() => change("personal")} />
    </>
  );
}
export const PersonalFromExample: StoryObj = {
  name: "От примера к своим PDF",
  render: () => <ExampleToFiles />,
};

function OverviewExample() {
  const [selected, select] = useState("");
  const rules = {
    id: "rules",
    file: new File([], "Правила.md"),
    pages: [{ text: "Запись открыта ежедневно до 20:00." }],
  };
  return (
    <>
      <Message
        documents={[sample, rules]}
        turn={{
          ...turn,
          question: "Обзор документов",
          additionalSources: [{ id: rules.id, hit: { quote: rules.pages[0].text, page: 1, score: 1 } }],
        }}
        open={({ doc, hit }) => select(doc.file.name + " · стр. " + hit?.page)}
      />
      <div role="status">{selected}</div>
    </>
  );
}
export const Overview: StoryObj = {
  name: "Обзор с несколькими источниками",
  render: () => <OverviewExample />,
};

function FirstVisit() {
  const [action, setAction] = useState("");
  return (
    <>
      <Start
        upload={() => setAction("Выбор PDF на устройстве")}
        example={() => setAction(turn.source.hit.quote)}
      />
      <div role="status">{action}</div>
    </>
  );
}
export const Welcome: StoryObj = { name: "Первый визит", render: () => <FirstVisit /> };

function DownloadExample({ initial }: { initial: string }) {
  const [status, show] = useState(initial);
  const [started, start] = useState(Date.now);
  const [open, toggle] = useState(true);
  return (
    <>
      <div className="catalog-panel catalog-stack">
        <h2>Офлайн-режим</h2>
        <p className="catalog-note">
          {initial === idle
            ? "Посмотрите, как приложение запрашивает разрешение на скачивание файлов для чтения PDF и распознавания сканов."
            : initial === failed
              ? "Проверьте, как выглядит ошибка и что происходит при повторной попытке."
              : "Посмотрите, как приложение показывает объём загрузки и оставшееся время."}{" "}
          Это демонстрация. Файлы не скачиваются.
        </p>
        <Button
          onClick={() => {
            show(initial);
            start(Date.now());
            toggle(true);
          }}
        >
          {initial === idle
            ? "Показать запрос"
            : initial === failed
              ? "Показать ошибку"
              : "Показать загрузку"}
        </Button>
      </div>
      {open && (
        <Modal name="Подготовка к работе без сети" kind="download" close={() => toggle(false)}>
          <Preparation
            status={status}
            retry={() => {
              start(Date.now());
              show(loading);
            }}
            transfer={
              status === loading
                ? { started, updated: started, loaded: 10080000, total: 16000000 }
                : undefined
            }
            close={() => toggle(false)}
          />
        </Modal>
      )}
    </>
  );
}
export const DownloadPrompt: StoryObj = {
  name: "Запрос на скачивание офлайн-пакета",
  render: () => <DownloadExample initial={idle} />,
};
export const Download: StoryObj = {
  name: "Подготовка к работе без сети",
  render: () => <DownloadExample initial={loading} />,
};
export const DownloadError: StoryObj = {
  name: "Ошибка загрузки офлайн-пакета",
  render: () => <DownloadExample initial={failed} />,
};

function ScanExample() {
  const [job] = useState(() => ({
    name: "Квитанции.pdf",
    started: Date.now(),
    page: { page: 4, pages: 10, ocr: 0.8 },
  }));
  const [cancelled, cancel] = useState(false);
  return cancelled ? (
    <p role="status">Обработка отменена. Файл не сохранён.</p>
  ) : (
    <Processing job={job} cancel={() => cancel(true)} />
  );
}
export const ScanProgress: StoryObj = { name: "Распознавание скана", render: () => <ScanExample /> };

function ScenarioStory() {
  const [visible, show] = useState(true);
  const [question, set] = useState("");
  return (
    <>
      <button onClick={() => show(true)}>Другие примеры</button>
      {visible && (
        <ScenarioPicker
          close={() => show(false)}
          choose={(scenario) => {
            set(scenario.question);
            show(false);
          }}
        />
      )}
      <p role="status">{question}</p>
    </>
  );
}
export const Scenarios: StoryObj = { name: "Примеры вопросов", render: () => <ScenarioStory /> };

function DemoSettings() {
  const [visible, show] = useState(true);
  const [enabled, change] = useState(false);
  return (
    <>
      <button onClick={() => show(true)}>Настройки</button>
      {visible && <PreferencesDialog enabled={enabled} change={change} close={() => show(false)} />}
    </>
  );
}

export const PresentationSettings: StoryObj = {
  name: "Постепенный показ ответа",
  render: () => <DemoSettings />,
};

type Result = "playing" | "cancelled" | "error" | "complete";
function PlaybackStory({
  initial = "playing",
  speed = 1,
  fail = false,
  missing = false,
  multiple = false,
}: {
  initial?: Result;
  speed?: number;
  fail?: boolean;
  missing?: boolean;
  multiple?: boolean;
}) {
  const [state, set] = useState<Result>(initial);
  const [retry, retried] = useState(false);
  const [source, select] = useState("");
  const second = {
    id: "rules",
    file: new File([], "Правила.md"),
    pages: [{ text: "Запись открыта ежедневно до 20:00." }],
  };
  const answer = missing
    ? { question: "Какой телефон у регистратуры?" }
    : multiple
      ? {
          ...turn,
          question: "Обзор документов",
          additionalSources: [{ id: second.id, hit: { page: 1, quote: second.pages[0].text, score: 1 } }],
        }
      : turn;
  const failed = fail && !retry;
  return (
    <div className="thread">
      {state === "playing" ? (
        <AnswerPlayback
          turn={answer}
          fail={failed}
          speed={speed}
          finish={() => set(failed ? "error" : "complete")}
          cancel={() => set("cancelled")}
        />
      ) : (
        <>
          {state === "complete" ? (
            <Message
              turn={answer}
              thumbnail={thumbnail}
              documents={[sample, second]}
              open={({ doc, hit }) => select(doc.file.name + " · стр. " + hit?.page)}
            />
          ) : (
            <>
              <div className="bubble">{answer.question}</div>
              {state === "error" ? (
                <Alert tone="error">Не удалось показать ответ. Повторите попытку.</Alert>
              ) : (
                <p role="status">Показ ответа отменён.</p>
              )}
            </>
          )}
          {source && <p role="status">{source}</p>}
          <button
            className="outline"
            onClick={() => {
              retried(state === "error");
              select("");
              set("playing");
            }}
          >
            {state === "error" ? "Повторить" : "Показать ещё раз"}
          </button>
        </>
      )}
    </div>
  );
}

export const SlowAnswer: StoryObj = { name: "Медленный ответ", render: () => <PlaybackStory speed={0.25} /> };
export const StreamingAnswer: StoryObj = {
  name: "Постепенный вывод ответа",
  render: () => <PlaybackStory />,
};
export const CancelledAnswer: StoryObj = {
  name: "Отмена показа ответа",
  render: () => <PlaybackStory initial="cancelled" />,
};
export const RetryAnswer: StoryObj = {
  name: "Ошибка ответа и повтор",
  render: () => <PlaybackStory initial="error" fail />,
};
export const MultipleAnswers: StoryObj = {
  name: "Демо с несколькими источниками",
  render: () => <PlaybackStory multiple />,
};
export const EmptyAnswer: StoryObj = { name: "Демо без совпадений", render: () => <PlaybackStory missing /> };
