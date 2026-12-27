import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { Button } from "@/shared/ui/context/button";
import { Input } from "@/shared/ui/context/input";
import { Label } from "@/shared/ui/label";
import { Mark } from "@/shared/ui/context/brand";
export default { title: "Доступность/Проверки" } satisfies Meta;
type Story = StoryObj;
function KeyboardExample() {
  const [value, set] = useState("");
  const [saved, save] = useState("");
  return (
    <form
      className="catalog-stack catalog-form"
      onSubmit={(e) => {
        e.preventDefault();
        save(value.trim());
      }}
    >
      <p className="catalog-note">
        <kbd>Tab</kbd> переводит фокус, <kbd>Enter</kbd> сохраняет название. Пустое значение сохранить нельзя.
      </p>
      <Label>
        Название диалога
        <Input value={value} onChange={(e) => set(e.target.value)} />
      </Label>
      <div>
        <Button type="submit" disabled={!value.trim()}>
          Сохранить
        </Button>
      </div>
      <p role="status">{saved && "Сохранено — " + saved}</p>
    </form>
  );
}
export const Keyboard: Story = { name: "Клавиатура и фокус", render: () => <KeyboardExample /> };
export const Reduced: Story = {
  name: "Уменьшение движения",
  render: () => (
    <div className="catalog-stack">
      <p className="catalog-note">
        Включите уменьшение движения в системе. Знак остановится, текст останется видимым.
      </p>
      <div className="catalog-row" role="status">
        <Mark busy />
        Обрабатываем документ…
      </div>
    </div>
  ),
};
