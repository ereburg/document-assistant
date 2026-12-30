import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { DocumentScopeButton } from "@context/ui/document-scope";
import { scopeLabel } from "../../apps/browser/scope";
import { ScopeDialog } from "../../apps/browser/scope-dialog";
import "../../apps/browser/workspace.css";
import "../../apps/browser/library.css";

export default { title: "Сценарии/Область поиска Web" } satisfies Meta;
const files = ["Выписка.pdf", "Выписка.pdf", "Договор.pdf"].map((name, i) => ({
  id: String(i),
  file: new File([], name),
  pages: Array.from({ length: i + 1 }, () => ({ text: "Пример" })),
}));
function Selection({ dark, initiallyOpen = true }: { dark: boolean; initiallyOpen?: boolean }) {
  const [ids, set] = useState(initiallyOpen ? ["0", "2"] : ["0"]);
  const [open, show] = useState(initiallyOpen);
  return (
    <div className={dark ? "web frame dark" : "web frame"} style={{ minHeight: 280 }}>
      <div style={{ margin: "auto", width: "100%", textAlign: "center" }}>
        <DocumentScopeButton label={scopeLabel(files, ids, false)} open={open} onClick={() => show(true)} />
      </div>
      {open && (
        <ScopeDialog
          samples={false}
          files={files}
          ids={ids}
          close={() => show(false)}
          apply={(next) => {
            set(next);
            show(false);
          }}
        />
      )}
    </div>
  );
}
export const SingleScope: StoryObj = {
  name: "Одна кнопка выбора документов",
  render: (_, context) => <Selection dark={context.globals.theme === "dark"} initiallyOpen={false} />,
};
export const MultipleFiles: StoryObj = {
  name: "Несколько PDF и отмена выбора",
  render: (_, context) => <Selection dark={context.globals.theme === "dark"} />,
};
