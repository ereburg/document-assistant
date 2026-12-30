import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useRef, useState } from "react";
import { History } from "../../apps/browser/history";
import type { Chat } from "../../apps/browser/model";
import "../../apps/browser/workspace.css";

export default { title: "Сценарии/История" } satisfies Meta;

const chats: Chat[] = ["first", "second"].map((id, index) => ({
  id,
  updated: Date.UTC(2026, 1, 1, 10, index),
  turns: [{ question: "Когда получить результаты?" }],
}));

function Example({ dark }: { dark: boolean }) {
  const [rows, setRows] = useState(chats);
  const [current, select] = useState("");
  const failOnce = useRef(true);
  return (
    <div
      className={dark ? "web frame dark" : "web frame"}
      style={{ width: "min(100%, 310px)", height: "auto" }}
    >
      <div className="kui-sidebar" data-mode="drawer" style={{ width: "100%", paddingBlock: 12 }}>
        {rows.length ? (
          <History
            chats={rows}
            current={current}
            select={select}
            disabled={false}
            change={async (command) => {
              if (command.kind === "delete") {
                setRows((before) => before.filter((row) => row.id !== command.id));
                return;
              }
              if (failOnce.current) {
                failOnce.current = false;
                throw Error("Сбой сохранения");
              }
              setRows((before) =>
                before.map((row) => (row.id === command.id ? { ...row, title: command.title } : row)),
              );
            }}
          />
        ) : (
          <p>Пока нет диалогов</p>
        )}
      </div>
    </div>
  );
}

export const HistoryRetry: StoryObj = {
  name: "Одинаковые названия и повтор сохранения",
  render: (_, context) => <Example dark={context.globals.theme === "dark"} />,
};
