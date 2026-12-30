import { Action, Button } from "@/shared/ui/button";
import { Mark } from "@/shared/ui/context/brand";
import { ArrowUpRight, MessagesSquare, Plus } from "lucide-react";
import Link from "next/link";

const suggestions = ["Какие документы доступны?", "О чём эти документы?"];

export type LibraryState = "loading" | "empty" | "processing" | "failed" | "unavailable";
const messages: Record<LibraryState, string> = {
  loading: "Проверяем документы…",
  empty: "Добавьте PDF, DOCX или Markdown. Можно начать с примеров.",
  processing: "Документы обрабатываются. Отправить вопрос можно, когда будет готов хотя бы один файл.",
  failed: "Не удалось обработать файлы. Подробности есть в списке документов.",
  unavailable: "Не удалось загрузить список документов.",
};

export function LibraryActions({
  state,
  add,
  examples,
  retry,
  disabled,
}: {
  state: LibraryState;
  add: () => void;
  examples: () => void;
  retry: () => void;
  disabled?: boolean;
}) {
  if (state === "loading") return null;
  return (
    <div className="mx-auto mt-3 grid max-w-sm gap-2 sm:flex sm:max-w-none sm:justify-center">
      {state === "empty" ? (
        <Button type="button" disabled={disabled} onClick={add}>
          <Plus aria-hidden />
          Добавить документ
        </Button>
      ) : state === "unavailable" ? (
        <Button type="button" onClick={retry}>
          Повторить загрузку списка
        </Button>
      ) : (
        <Button asChild>
          <Link href="/documents" prefetch={false}>
            Открыть документы
          </Link>
        </Button>
      )}
      <Button type="button" disabled={disabled} variant="outline" onClick={examples}>
        <MessagesSquare aria-hidden />
        Перейти к примерам
      </Button>
    </div>
  );
}

export function Welcome({ scoped = false, state }: { scoped?: boolean; state?: LibraryState } = {}) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 text-center group-data-keyboard/shell:hidden">
      <div className="stationery mb-2 [@media(max-height:650px)]:hidden">
        <Mark />
      </div>
      <h2 className="text-[clamp(1.55rem,4vw,2.65rem)] leading-tight">Спросите по документам</h2>
      <p aria-live="polite" className="max-w-sm text-sm leading-6 text-muted-foreground sm:text-base">
        {state
          ? messages[state]
          : scoped
            ? "Поиск идёт только по выбранным документам. Сверьте ответ с оригиналом по цитате."
            : "Поиск идёт только по вашим файлам. Добавьте документ кнопкой «+» или выберите уже загруженный."}
      </p>
    </div>
  );
}

export function Examples({ ask, scoped }: { scoped?: boolean; ask: (question: string) => void }) {
  return (
    <div className="flex flex-wrap justify-center gap-2 px-3 group-data-keyboard/shell:hidden">
      {(scoped ? ["О чём этот документ?", "Какие основные условия?"] : suggestions).map((question) => (
        <Action
          key={question}
          className="suggestion inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-2.5 text-[13px] font-medium hover:bg-accent hover:text-accent-foreground"
          onClick={() => ask(question)}
        >
          {question}
          <ArrowUpRight className="size-3.5 text-muted-foreground" />
        </Action>
      ))}
    </div>
  );
}
