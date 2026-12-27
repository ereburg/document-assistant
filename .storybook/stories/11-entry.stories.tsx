import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ExamplePreview } from "@/views/login/ui/example-preview";
import "@/views/login/ui/entry.css";

export default { title: "Сценарии/Вход" } satisfies Meta;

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
