import { ScenarioPicker } from "../../apps/browser/scenario-picker";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { Availability, Documents, Message, ready } from "../../apps/browser/controls";
import { Start, Processing, Preparation } from "../../apps/browser/welcome";
import { loading } from "../../apps/browser/use-offline";
import "../../apps/browser/workspace.css";
import "../../apps/browser/welcome.css";
const sample = {
  id: "scan",
  file: new File([], "Памятка пациента.pdf"),
  pages: [{ text: "" }, { text: "", layer: { width: 10, height: 10, words: [] } }],
  prompt: "Где получить результаты анализов?",
};
const turn = {
  question: sample.prompt,
  source: {
    id: sample.id,
    hit: { page: 2, quote: "Результаты анализов выдают в кабинете 214 на втором этаже.", score: 2 },
  },
};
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
      <Availability status="Загрузка ресурсов…" />
      <Availability status="Не удалось сохранить ресурсы" />
    </>
  ),
};
function Citation() {
  const [expanded, set] = useState(false);
  return (
    <>
      <Message turn={turn} doc={sample} open={() => set(true)} />
      {expanded && (
        <div className="safe">
          <div>
            Страница 2<small>{turn.source.hit.quote}</small>
            <button onClick={() => set(false)}>Закрыть</button>
          </div>
        </div>
      )}
    </>
  );
}
export const LocalAnswer: StoryObj = { name: "Локальный ответ с цитатой", render: () => <Citation /> };
export const NoMatch: StoryObj = {
  name: "Нет совпадений",
  render: () => <Message turn={{ question: "Какой телефон у регистратуры?" }} open={() => {}} />,
};
function List() {
  const [note, set] = useState("");
  return (
    <>
      <Documents
        files={[sample]}
        upload={() => set("Выбор PDF на устройстве")}
        example={() => set("Пример")}
        open={() => set("Памятка пациента · 2 страницы")}
        remove={() => {}}
      />
      <p role="status">{note}</p>
    </>
  );
}
export const LocalFiles: StoryObj = { name: "Библиотека и фильтр", render: () => <List /> };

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

function DownloadExample() {
  const [started] = useState(Date.now);
  const [open, toggle] = useState(true);
  return (
    <div className="archive">
      {open ? (
        <Preparation
          status={loading}
          transfer={{ started, updated: started, loaded: 14800000, total: 23400000 }}
          close={() => toggle(false)}
        />
      ) : (
        <button className="status" onClick={() => toggle(true)}>
          Загрузка · 63%
        </button>
      )}
    </div>
  );
}
export const Download: StoryObj = { name: "Подготовка к работе без сети", render: () => <DownloadExample /> };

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
