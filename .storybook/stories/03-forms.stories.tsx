import { useState, useRef } from "react";
import { Button } from "@/shared/ui/button";
import "../../apps/browser/workspace.css";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Input, NativeSelect, FieldError, Switch, Checkbox } from "@/shared/ui/input";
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
    <div className="catalog-form grid gap-2">
      <Label>
        Email
        <Input type="email" aria-invalid="true" aria-describedby="hint" defaultValue="example.org" />
      </Label>
      <FieldError id="hint">Добавьте имя и знак @ перед доменом.</FieldError>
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
        Стрелками можно перейти к недоступной модели и узнать причину. Выбрать её нельзя.
      </p>
      <div className="catalog-row">
        <ModelSelect />
      </div>
    </div>
  ),
};

function FormPreview({ product, dark }: { product: "Web" | "Server"; dark: boolean }) {
  const [enabled, setEnabled] = useState(false);
  return (
    <section
      aria-label={product}
      className={`catalog-panel catalog-actions ${product === "Web" ? "web frame" : ""} ${dark ? "dark" : ""}`}
    >
      <h2>{product}</h2>
      <Label>
        Название диалога
        <Input defaultValue="График приёма" />
      </Label>
      <Label>
        Вопрос
        <Textarea placeholder="Что нужно уточнить?" />
      </Label>
      <Label>
        Формат
        <NativeSelect>
          <option>Все форматы</option>
          <option>PDF</option>
          <option disabled>DOCX</option>
          <option>Markdown</option>
        </NativeSelect>
      </Label>
      <Label className="catalog-choice">
        <Checkbox defaultChecked />
        Памятка пациента.pdf
      </Label>
      <Label className="catalog-choice">
        Показывать ответ постепенно
        <Switch checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
      </Label>
    </section>
  );
}
export const FieldParity: Story = {
  name: "Поля Web и Server",
  render: (_, context) => (
    <div className="catalog-stack">
      <p className="catalog-note">
        Одни и те же элементы в оформлении каждого приложения. Изменения остаются в этой истории.
      </p>
      <div className="catalog-grid">
        {(["Web", "Server"] as const).map((product) => (
          <FormPreview key={product} product={product} dark={context.globals.theme === "dark"} />
        ))}
      </div>
    </div>
  ),
};

function Validation() {
  const [name, edit] = useState("");
  const [phase, set] = useState<"idle" | "invalid" | "pending" | "saved">("idle");
  const input = useRef<HTMLInputElement>(null);
  const invalid = phase === "invalid",
    busy = phase === "pending";
  return (
    <form
      className="catalog-stack catalog-form"
      noValidate
      aria-busy={busy}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        if (!name.trim()) {
          set("invalid");
          input.current?.focus();
          return;
        }
        set("pending");
        await new Promise((resolve) => setTimeout(resolve, 800));
        set("saved");
      }}
    >
      <Label>
        Документ
        <Input value="Памятка пациента.pdf" readOnly />
      </Label>
      <Label htmlFor="chat-name">Название диалога</Label>
      <Input
        ref={input}
        id="chat-name"
        required
        value={name}
        onChange={(e) => {
          edit(e.target.value);
          set("idle");
        }}
        disabled={busy}
        aria-invalid={invalid}
        aria-describedby={invalid ? "name-error" : undefined}
      />
      <FieldError id="name-error">{invalid && "Введите название диалога."}</FieldError>
      <Label className="catalog-choice">
        <Checkbox disabled />
        Поделиться диалогом
      </Label>
      <Button type="submit" busy={busy}>
        {busy ? "Сохраняю…" : "Сохранить"}
      </Button>
      <output>{phase === "saved" ? "Название сохранено в примере" : ""}</output>
    </form>
  );
}
export const FieldValidation: Story = { name: "Проверка и сохранение", render: () => <Validation /> };
