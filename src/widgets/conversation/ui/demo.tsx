import { Action } from "@/shared/ui/button";
import { ArrowUpRight, ScanText } from "lucide-react";
import { Mark } from "@/shared/ui/context/brand";

import { demoExamples as examples } from "@/shared/config/demo-examples";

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
          <Action type="button" className="suggestion" key={question} onClick={() => ask(question)}>
            <span aria-hidden>
              <Icon size={18} />
            </span>
            {question}
            <small>{label}</small>
            <ArrowUpRight size={17} aria-hidden />
          </Action>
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
        Здесь только примеры клиники «Северная».
        <br className="hidden sm:block" /> Выберите вопрос и проверьте ответ по цитате.
      </p>
    </div>
  );
}
