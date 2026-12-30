import { useRef, useState } from "react";
import { Bookmark, Upload } from "lucide-react";
import {
  AddIcon,
  CloseIcon,
  SendIcon,
  PreviousPageIcon,
  NextPageIcon,
  ExpandIcon,
  CollapseIcon,
} from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { InputGroupButton } from "@/shared/ui/context/input-group";
import "../../apps/browser/workspace.css";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Button } from "@/shared/ui/button";
import { Spinner } from "@/shared/ui/spinner";

const meta = {
  title: "Компоненты/Кнопка",
  component: Button,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Одно основное действие на блок. Для входа и сохранения используйте основную кнопку. Обычный выход обратим. Выход из демо лишает доступа к данным, поэтому он, как и удаление, получает красный текст и подтверждение destructive. У кнопки с одной иконкой должно быть доступное имя.",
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
      <Button variant="outline">Выйти</Button>
      <Button variant="ghost" data-danger="">
        Выйти из демо
      </Button>
      <Button variant="destructive">Удалить</Button>
      <Button variant="link">Подробнее</Button>
    </div>
  ),
};
export const Busy: Story = {
  name: "Ожидание",
  args: {
    busy: true,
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

function DocumentActions({ product, dark }: { product: "Web" | "Server"; dark: boolean }) {
  const [page, setPage] = useState(1);
  const [marked, setMarked] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const passages = [
    "Запись на приём открывается в 8:00.",
    "Результаты выдают в кабинете 214.",
    "Регистратура работает до 19:00.",
  ];
  const web = product === "Web";
  return (
    <section
      aria-label={product}
      className={`catalog-panel catalog-actions ${web ? "web frame" : ""} ${dark ? "dark" : ""}`}
    >
      <h2>{product}</h2>
      <div className="catalog-row">
        <Button
          size="icon"
          variant="outline"
          aria-label="Предыдущая страница"
          disabled={page === 1}
          onClick={() => setPage(page - 1)}
        >
          <PreviousPageIcon />
        </Button>
        <span aria-live="polite">Стр. {page} из 3</span>
        <Button
          size="icon"
          variant="outline"
          aria-label="Следующая страница"
          disabled={page === 3}
          onClick={() => setPage(page + 1)}
        >
          <NextPageIcon />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Закладка"
          aria-pressed={marked}
          onClick={() => setMarked(!marked)}
        >
          <Bookmark fill={marked ? "currentColor" : "none"} />
        </Button>
      </div>
      <div className="catalog-row">
        <Button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? <CollapseIcon /> : <ExpandIcon />}
          {expanded ? "Скрыть текст" : "Показать текст"}
        </Button>
        <Button
          variant="outline"
          disabled={!marked && !expanded && page === 1}
          onClick={() => {
            setMarked(false);
            setExpanded(false);
            setPage(1);
          }}
        >
          Сбросить
        </Button>
      </div>
      {expanded && <blockquote>{passages[page - 1]}</blockquote>}
      <div className="catalog-row">
        <Button variant="secondary" busy>
          <Spinner />
          Обработка PDF…
        </Button>
      </div>
    </section>
  );
}

export const ButtonParity: Story = {
  name: "Действия в Web и Server",
  render: (_, context) => (
    <div className="catalog-stack">
      <p className="catalog-note">
        Перелистните страницу, поставьте закладку и откройте текст. Переключите тему в панели Storybook.
      </p>
      <div className="catalog-grid">
        <DocumentActions product="Web" dark={context.globals.theme === "dark"} />
        <DocumentActions product="Server" dark={context.globals.theme === "dark"} />
      </div>
    </div>
  ),
};

function ActionForm() {
  const [result, setResult] = useState("Введите вопрос");
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      className="catalog-panel catalog-stack"
      onSubmit={(event) => {
        event.preventDefault();
        setResult("Отправлено · " + input.current?.value);
      }}
    >
      <div className="catalog-row">
        <Button asChild variant="outline">
          <label>
            <AddIcon />
            Выбрать PDF
            <input
              type="file"
              accept=".pdf"
              className="sr-only"
              onChange={(event) => setResult(event.target.files?.[0]?.name ?? "Введите вопрос")}
            />
          </label>
        </Button>
        <Button asChild variant="link">
          <a href="#question">К вопросу</a>
        </Button>
        <Button asChild disabled variant="link">
          <a href="#archive">Архив</a>
        </Button>
      </div>
      <div className="catalog-row">
        <Input
          id="question"
          aria-label="Вопрос"
          className="min-w-0 flex-auto basis-40"
          ref={input}
          placeholder="Ваш вопрос"
          required
        />
        <InputGroupButton
          size="icon-sm"
          aria-label="Очистить"
          onClick={() => {
            if (input.current) {
              input.current.value = "";
              input.current.focus();
            }
          }}
        >
          <CloseIcon />
        </InputGroupButton>
        <Button type="submit">
          <SendIcon />
          Отправить
        </Button>
      </div>
      <output>{result}</output>
    </form>
  );
}

export const ButtonForm: Story = { name: "Форма и ссылки", render: () => <ActionForm /> };
