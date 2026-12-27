import { useId, useRef } from "react";
import { ArrowUpRight, Clock3, Coins, Info, Phone, ScanText, X } from "lucide-react";
import { Mark } from "@/shared/ui/context/brand";
import { Button } from "@/shared/ui/button";

const examples = [
  {
    question: "Где получить результаты анализов?",
    title: "Выдача результатов",
    label: "Скан PDF",
    Icon: ScanText,
  },
  { question: "Сколько стоит приём невролога?", title: "Стоимость приёма", label: "Тарифы", Icon: Coins },
  {
    question: "Какой телефон у регистратуры?",
    title: "Телефон регистратуры",
    label: "Нет данных",
    missing: true,
    Icon: Phone,
  },
];

export function demoTitle(title: string) {
  return examples.find((example) => example.question === title)?.title ?? title;
}

export function DemoExamples({
  ask,
  recovery = false,
  remaining = Infinity,
}: {
  ask: (question: string) => void;
  recovery?: boolean;
  remaining?: number;
}) {
  return (
    <div className="demo-examples">
      {examples
        .filter(({ question, missing }) => question.length <= remaining && (!recovery || !missing))
        .map(({ question, label, Icon }) => (
          <button type="button" className="suggestion" key={question} onClick={() => ask(question)}>
            <span aria-hidden>
              <Icon size={18} />
            </span>
            {question}
            <small>{label}</small>
            <ArrowUpRight size={17} aria-hidden />
          </button>
        ))}
    </div>
  );
}

export function DemoIntro() {
  return (
    <div className="demo-intro text-center group-data-keyboard/shell:hidden">
      <div className="demo-stack stationery" aria-hidden>
        {[0, 1, 2].map((n) => (
          <div key={n}>
            <Mark />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        ))}
        <b>
          <ScanText />
        </b>
      </div>
      <h2>Спросите по документам</h2>
      <p>
        В демо уже есть 6 документов клиники «Северная».
        <br className="hidden sm:block" /> Выберите вопрос и проверьте ответ по цитате.
      </p>
    </div>
  );
}

export function DemoInfo({ startTour }: { startTour?: () => void } = {}) {
  const heading = useId();
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className="demo-info suggestion"
        onClick={() => ref.current?.showModal()}
      >
        <Clock3 size={15} />
        Демо · 24 ч<Info className="hidden sm:block" size={15} />
      </button>
      <dialog
        ref={ref}
        aria-labelledby={heading}
        className="demo-dialog"
        onClick={(e) => {
          if (e.target === e.currentTarget) ref.current?.close();
        }}
      >
        <div className="p-6">
          <div className="flex items-center justify-between">
            <h2 id={heading} className="text-xl font-bold">
              Деморежим
            </h2>
            <Button variant="ghost" size="icon" aria-label="Закрыть" onClick={() => ref.current?.close()}>
              <X />
            </Button>
          </div>
          <p>
            Доступ действует 24 часа с момента входа. Затем при очередной очистке временный аккаунт, диалоги и
            загруженные файлы удаляются.
          </p>
          <p>
            В режиме «Демо» ответ составляется из найденных фрагментов. При облачной обработке текст
            документов и вопросы могут передаваться провайдеру.
          </p>
          <strong>Используйте только тестовые данные.</strong>
          {startTour && (
            <Button
              type="button"
              className="mt-4 w-full"
              onClick={() => {
                ref.current?.close();
                startTour();
              }}
            >
              Показать тур
            </Button>
          )}
        </div>
      </dialog>
    </>
  );
}
