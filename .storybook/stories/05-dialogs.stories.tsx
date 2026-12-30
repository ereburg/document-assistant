import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { Button } from "@/shared/ui/button";
import { Dialog, Sheet } from "@/shared/ui/dialog";
import { DeleteConfirmation } from "@/features/document-controls/ui/delete-document";
import { Removal } from "../../apps/browser/removal";
import "../../apps/browser/workspace.css";
import { sample } from "./source-example";
import { DeleteIcon } from "@/shared/ui/icons";

export default { title: "Компоненты/Dialog и Sheet" } satisfies Meta;
type Story = StoryObj;
function Preview({ dark, product }: { dark: boolean; product: "Web" | "Server" }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const close = () => setOpen(false);
  const finish = () => {
    setDone(true);
    close();
  };
  return (
    <section
      aria-label={product}
      className={`catalog-panel catalog-actions ${product === "Web" ? "web frame" : ""} ${dark ? "dark" : ""}`}
    >
      <h2>{product}</h2>
      <div>{sample.file.name}</div>
      <div className="catalog-row">
        <Button
          variant="ghost"
          data-danger=""
          onClick={() => {
            setDone(false);
            setOpen(true);
          }}
        >
          <DeleteIcon />
          Удалить документ
        </Button>
      </div>
      {done && <output>Действие подтверждено</output>}
      {open &&
        (product === "Web" ? (
          <Removal target={sample} remove={() => setDone(true)} close={close} />
        ) : (
          <DeleteConfirmation
            row={{ id: "preview", title: sample.file.name }}
            remove={async () => true}
            cancel={close}
            removed={finish}
          />
        ))}
    </section>
  );
}

export const DialogParity: Story = {
  name: "Подтверждения Web и Server",
  render: (_, context) => (
    <div className="catalog-stack">
      <p className="catalog-note">
        Сравните удаление одного PDF. В Web исчезнут связанные ответы, в Server они останутся в истории. Здесь
        данные не удаляются.
      </p>
      <div className="catalog-grid">
        {(["Web", "Server"] as const).map((product) => (
          <Preview key={product} product={product} dark={context.globals.theme === "dark"} />
        ))}
      </div>
    </div>
  ),
};

function Layouts() {
  const [choice, choose] = useState<"adaptive" | "sheet" | null>(null);
  const Surface = choice === "sheet" ? Sheet : Dialog;
  const close = () => choose(null);
  return (
    <div className="catalog-stack">
      <div className="catalog-row">
        <Button onClick={() => choose("adaptive")}>Открыть диалог</Button>
        <Button onClick={() => choose("sheet")} variant="outline">
          Открыть нижнюю панель
        </Button>
      </div>
      {choice && (
        <Surface open title="Фрагмент документа" onRequestClose={close}>
          <div className="catalog-stack">
            <strong>Памятка пациента · Страница 2</strong>
            <p>Результаты анализов выдают в кабинете 214 на втором этаже.</p>
            <Button onClick={close}>Вернуться к ответу</Button>
          </div>
        </Surface>
      )}
    </div>
  );
}
export const DialogLayouts: Story = { name: "Диалог и нижняя панель", render: () => <Layouts /> };
