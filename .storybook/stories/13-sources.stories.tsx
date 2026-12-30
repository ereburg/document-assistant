import { Input } from "@context/ui/fields";
import { useState } from "react";
import { Message, Modal } from "../../apps/browser/controls";
import type { Source } from "../../apps/browser/reader";
import type { Turn } from "../../apps/browser/model";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SourceExample } from "./source-example";
import "../../apps/browser/workspace.css";
import "../../apps/browser/playback.css";

export default {
  title: "Компоненты/Карточка источника",
  decorators: [
    (Story, context) => (
      <div
        className={context.globals.theme === "dark" ? "web frame dark" : "web frame"}
        style={{ height: "auto", display: "block", padding: 6 }}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta;

export const CombinedSource: StoryObj = {
  name: "B + C · Миниатюра и контекст",
  render: () => <SourceExample />,
};
export const MultipleLinks: StoryObj = {
  name: "A · Несколько источников",
  render: () => <SourceExample multiple />,
};
export const CompactSource: StoryObj = {
  name: "A · Ссылка",
  render: () => <SourceExample variant="compact" />,
};
export const PreviewSource: StoryObj = {
  name: "B · Миниатюра",
  render: () => <SourceExample variant="preview" />,
};
export const ContextSource: StoryObj = {
  name: "C · Контекст",
  render: () => <SourceExample variant="context" />,
};
export const LongSource: StoryObj = { name: "Длинное имя файла", render: () => <SourceExample long /> };

const receipts = [
  ["Сентябрь", "3 480"],
  ["Октябрь", "4 120"],
].map(([month, amount]) => ({
  id: month,
  file: new File([], "Квитанция за " + month.toLowerCase() + ".pdf"),
  pages: [{ text: "Коворкинг «Полюс». Итого к оплате за " + month.toLowerCase() + " — " + amount + " ₽." }],
}));
const choices = receipts.map((d) => ({
  id: d.id,
  hit: { page: 1, score: 1, quote: d.pages[0].text.slice("Коворкинг «Полюс». ".length) },
}));

function Decision({ missing = false }: { missing?: boolean }) {
  const [turn, set] = useState<Turn>(
    missing
      ? { question: "Какой телефон у коворкинга?", searchedIn: receipts[0].id }
      : { question: "Сколько к оплате?", choices },
  );
  const [source, open] = useState<Source>();
  const [edit, revise] = useState(false);
  return (
    <>
      <Message
        turn={turn}
        documents={receipts}
        choose={(source) => set({ ...turn, source })}
        open={open}
        revise={edit ? undefined : () => revise(true)}
      />
      {edit && (
        <form className="kui-group" data-embedded="" onSubmit={(e) => e.preventDefault()}>
          <Input embedded aria-label="Изменить вопрос" defaultValue={turn.question} />
        </form>
      )}
      {source && (
        <Modal name="Источник" close={() => open(undefined)}>
          <h3>{source.doc.file.name}</h3>
          <p>{source.doc.pages[0].text}</p>
          <button onClick={() => open(undefined)}>Вернуться к ответу</button>
        </Modal>
      )}
    </>
  );
}
export const ChooseReceipt: StoryObj = { name: "Выбор между квитанциями", render: () => <Decision /> };
export const MissingFact: StoryObj = {
  name: "Нет подтверждения в файле",
  render: () => <Decision missing />,
};
