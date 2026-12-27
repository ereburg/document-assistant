import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Input } from "@/shared/ui/context/input";
import { Textarea } from "@/shared/ui/context/textarea";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/shared/ui/context/input-group";
import { Label } from "@/shared/ui/label";
import { Search } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/context/select";

export default { title: "Компоненты/Поля и выбор" } satisfies Meta;
type Story = StoryObj;
export const Fields: Story = {
  name: "Текст и поиск",
  render: () => (
    <div className="catalog-stack catalog-form">
      <Label>
        Название диалога
        <Input defaultValue="График приёма" />
      </Label>
      <InputGroup>
        <InputGroupInput type="search" aria-label="Поиск документов" placeholder="Найти документ" />
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
      </InputGroup>
      <Label>
        Вопрос
        <Textarea placeholder="Что нужно уточнить?" />
      </Label>
      <Label>
        Провайдер
        <Input value="Демо" readOnly />
      </Label>
    </div>
  ),
};
export const Invalid: Story = {
  name: "Ошибка ввода",
  render: () => (
    <div className="catalog-form">
      <Label>
        Email
        <Input type="email" aria-invalid="true" aria-describedby="hint" defaultValue="example.org" />
      </Label>
      <p id="hint" style={{ color: "var(--destructive)" }}>
        Добавьте имя и знак @ перед доменом.
      </p>
    </div>
  ),
};
function ModelSelect() {
  const models = { auto: "Авто", local: "Локальная модель", cloud: "OpenRouter (нет ключа)", demo: "Демо" };
  return (
    <Select items={models} defaultValue="auto">
      <SelectTrigger aria-label="Провайдер">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(models).map(([id, name]) => (
          <SelectItem key={id} value={id} disabled={id === "cloud"}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
export const Provider: Story = {
  name: "Выбор модели",
  render: () => (
    <div className="catalog-stack">
      <p className="catalog-note">
        Откройте список. Недоступные модели пропускаются при навигации стрелками.
      </p>
      <div className="catalog-row">
        <ModelSelect />
      </div>
    </div>
  ),
};
