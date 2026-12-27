import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Button } from "@/shared/ui/context/button";
import { Spinner } from "@/shared/ui/context/spinner";
import { Upload } from "lucide-react";

const meta = {
  title: "Компоненты/Кнопка",
  component: Button,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Одно основное действие на блок. Для необратимых операций используйте destructive с подтверждением. У кнопки с одной иконкой должно быть доступное имя.",
      },
    },
  },
  args: { children: "Загрузить", variant: "default", size: "default", disabled: false },
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "secondary", "outline", "ghost", "destructive", "link"],
    },
    size: { control: "select", options: ["xs", "sm", "default", "lg"] },
  },
} satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Playground: Story = { name: "Параметры кнопки" };
export const Variants: Story = {
  name: "Иерархия действий",
  render: () => (
    <div className="catalog-row">
      <Button>
        <Upload />
        Загрузить
      </Button>
      <Button variant="secondary">Новый диалог</Button>
      <Button variant="outline">Отмена</Button>
      <Button variant="ghost">Закрыть</Button>
      <Button variant="destructive">Удалить</Button>
      <Button variant="link">Подробнее</Button>
    </div>
  ),
};
export const Busy: Story = {
  name: "Ожидание",
  args: {
    disabled: true,
    "aria-busy": true,
    children: (
      <>
        <Spinner />
        Загрузка…
      </>
    ),
  },
};
export const IconOnly: Story = {
  name: "Только иконка",
  args: { "aria-label": "Загрузить файл", size: "icon", children: <Upload /> },
  argTypes: { size: { options: ["icon-xs", "icon-sm", "icon", "icon-lg"] } },
};
