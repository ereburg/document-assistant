import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Button } from "@context/ui/button";
import { ScopeDialog } from "../../apps/browser/scope-dialog";
import "../../apps/browser/workspace.css";
import "../../apps/browser/library.css";

export default { title: "Сценарии/Область поиска Web" } satisfies Meta;
const files = ["Выписка.pdf", "Выписка.pdf", "Договор.pdf"].map((name, i) => ({
  id: String(i),
  file: new File([], name),
  pages: Array.from({ length: i + 1 }, () => ({ text: "Пример" })),
}));
function Selection({ dark }: { dark: boolean }) {
  const [ids, set] = useState(["0", "2"]);
  const [open, show] = useState(true);
  return (
    <div className={dark ? "web frame dark" : "web frame"} style={{ minHeight: 280 }}>
      <Button style={{ margin: "auto" }} onClick={() => show(true)}>
        {ids.length ? "Выбрано · " + ids.length : "Все документы"}
      </Button>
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
export const MultipleFiles: StoryObj = {
  name: "Несколько PDF и отмена выбора",
  render: (_, context) => <Selection dark={context.globals.theme === "dark"} />,
};
