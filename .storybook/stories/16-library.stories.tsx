import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useId, useState } from "react";
import { LibrarySwitch, type LibrarySpace } from "@/entities/document/ui-library-switch";
import { Badge, tabPanel } from "@/shared/ui/states";

export default { title: "Сценарии/Библиотека Server" } satisfies Meta;
function Library({ initial }: { initial: LibrarySpace }) {
  const panel = useId();
  const [space, select] = useState(initial);
  const examples = space === "examples";
  return (
    <section className="catalog-panel mx-auto w-full max-w-lg">
      <h2>Документы</h2>
      <LibrarySwitch space={space} change={select} panelId={panel} />
      <div {...tabPanel(panel, space)} className="mt-4 flex flex-col gap-3">
        <p role="status" className="text-sm text-muted-foreground">
          {examples ? "Поиск только по примерам." : "Поиск только по вашим файлам."}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3">
          <strong>{examples ? "Памятка пациента.pdf" : "Моя памятка.pdf"}</strong>
          <Badge tone={examples ? "neutral" : "success"}>{examples ? "Пример" : "Готов"}</Badge>
        </div>
      </div>
    </section>
  );
}
export const ServerCollections: StoryObj = {
  name: "Свои документы",
  render: () => <Library initial="personal" />,
};
export const ExampleCollection: StoryObj = { name: "Примеры", render: () => <Library initial="examples" /> };
