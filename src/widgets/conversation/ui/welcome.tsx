import { Action } from "@/shared/ui/button";
import { Mark } from "@/shared/ui/context/brand";
import { ArrowUpRight } from "lucide-react";

const suggestions = ["Какие документы доступны?", "О чём эти документы?"];

export function Welcome({ scoped = false }: { scoped?: boolean } = {}) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 text-center group-data-keyboard/shell:hidden">
      <div className="stationery mb-2 [@media(max-height:650px)]:hidden">
        <Mark />
      </div>
      <h2 className="text-[clamp(1.55rem,4vw,2.65rem)] leading-tight">Спросите по документам</h2>
      <p className="max-w-sm text-sm leading-6 text-muted-foreground sm:text-base">
        {scoped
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
