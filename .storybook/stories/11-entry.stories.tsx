import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { EntryActions } from "@/features/demo-login/ui/entry-actions";
import { DemoPanel, ExitPrompt, type Destination } from "@/features/session-exit/ui";
import { Button } from "@/shared/ui/button";
import "@/app/demo.css";
import { ExamplePreview } from "@/views/login/ui/example-preview";
import "@/views/login/ui/entry.css";

export default { title: "Сценарии/Вход" } satisfies Meta;

function SessionExample({ guest = false, retry = false }: { guest?: boolean; retry?: boolean }) {
  const [dialog, show] = useState(true);
  const [to, prompt] = useState<Destination | null>(retry ? "login" : null);
  const [offline, fail] = useState(retry);
  const [result, report] = useState("");
  return (
    <>
      <Button
        onClick={() => {
          show(true);
          fail(retry);
          report("");
        }}
      >
        Демо · 24 ч
      </Button>
      {result && <p role="status">{result}</p>}
      {dialog && (
        <DemoPanel
          accountLogin={!guest}
          startTour={() => report("Запущен тур")}
          close={() => show(false)}
          request={prompt}
        />
      )}
      {to && (
        <ExitPrompt
          destination={to}
          cancel={() => prompt(null)}
          confirm={async () => {
            if (!offline) return true;
            fail(false);
            return false;
          }}
          done={() => {
            report(to === "account" ? "Форма входа" : "Сессия завершена");
            prompt(null);
            show(false);
          }}
        />
      )}
    </>
  );
}

export const DemoSession: StoryObj = { name: "Демо и переход в аккаунт", render: () => <SessionExample /> };
export const GuestSession: StoryObj = {
  name: "Только гостевой вход",
  render: () => <SessionExample guest />,
};
export const ExitRetry: StoryObj = {
  name: "Выход и повтор после сбоя",
  render: () => <SessionExample retry />,
};

export const FirstVisit: StoryObj = {
  tags: ["showcase"],
  name: "От вопроса до точной цитаты",
  render: () => (
    <div className="catalog-stack">
      <p className="catalog-note">
        Выберите пример и откройте источник под ответом. В примере «Нет данных» можно проверить, как выглядит
        ответ без цитаты.
      </p>
      <div style={{ maxWidth: 540, width: "100%" }}>
        <ExamplePreview scanUrl={new URL("../../public/login/demo-scan.png", import.meta.url).href} />
      </div>
    </div>
  ),
};

function EntryChoice() {
  const [action, choose] = useState("");
  return (
    <div className="entry" style={{ width: "100%", height: "auto", minHeight: 0 }}>
      <EntryActions primary direct ready login={choose} />
      <p role="status">
        {action === "tour"
          ? "Шаг 1 из 3 · Выберите документы"
          : action === "example"
            ? "Результаты анализов выдают в кабинете 214 на втором этаже."
            : "Без регистрации · Доступ на 24 часа"}
      </p>
    </div>
  );
}
export const EntryChoiceStory: StoryObj = { name: "Пример или знакомство", render: () => <EntryChoice /> };
