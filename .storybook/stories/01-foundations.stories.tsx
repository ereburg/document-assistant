import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Mark } from "@/shared/ui/context/brand";
import { Button } from "@/shared/ui/button";

export default { title: "Основы/Контекст" } satisfies Meta;
type Story = StoryObj;
export const Overview: Story = {
  tags: ["showcase"],
  name: "Интерфейс по документам",
  render: (_, { globals }) => (
    <div className="catalog-stack">
      <div className="catalog-intro">
        <Mark />
        <p>
          Выберите раздел. Сверху можно сменить тему и ширину экрана. В примерах компонентов откройте Controls
          для настройки параметров или Accessibility для проверки доступности.
        </p>
      </div>
      <div className="catalog-links">
        {[
          ["Компоненты", "Кнопки, формы, списки и уведомления", "компоненты-кнопка--playground"],
          ["Первый визит", "Скан PDF, тарифы и вопрос без ответа", "сценарии-вход--first-visit"],
          ["Чат", "Ответ с переходом к цитате", "сценарии-чат--cited"],
          ["Квоты", "Остаток запросов и лимиты", "сценарии-квоты-и-знакомство--quota-meter"],
          ["Состояния", "Ожидание, ошибки и длинный текст", "состояния-библиотека--offline"],
          ["Доступность", "Клавиатура, фокус и движение", "доступность-проверки--keyboard"],
        ].map(([title, note, id]) => (
          <a
            key={title}
            className="catalog-panel"
            href={"./?path=/story/" + id + (globals.theme === "dark" ? "&globals=theme:dark" : "")}
            target="_parent"
          >
            <h2>
              {title}
              <ArrowUpRight aria-hidden="true" size={18} />
            </h2>
            <p className="catalog-note">{note}</p>
          </a>
        ))}
      </div>
      <p className="catalog-note">
        Все файлы и ответы демонстрационные. Примеры работают без авторизации, базы и модели.
      </p>
    </div>
  ),
};
const colors = {
  background: "Страница",
  card: "Карточка",
  popover: "Всплывающее окно",
  border: "Разделитель",
  foreground: "Текст",
  "muted-foreground": "Подпись",
  primary: "Действие",
  accent: "Выбор",
  success: "Успех",
  destructive: "Ошибка",
  highlight: "Цитата",
  paper: "Документ",
};
export const Palette: Story = {
  name: "Цвета",
  render: () => (
    <div className="catalog-grid">
      {Object.entries(colors).map(([key, title]) => (
        <div key={key} className="catalog-panel">
          <div className="catalog-chip" style={{ background: "var(--" + key + ")" }} />
          <strong>{title}</strong>
          <p className="catalog-swatch">--{key}</p>
        </div>
      ))}
    </div>
  ),
};
export const Type: Story = {
  name: "Типографика",
  render: () => (
    <div className="catalog-stack">
      {[
        [36, 700, "Документы"],
        [20, 700, "Проверка источника"],
        [16, 500, "Приём длится 30 минут."],
        [14, 500, "Запись доступна до 20:00."],
        [13, 500, "Страница 2 · Распознано"],
      ].map(([size, weight, text]) => (
        <div key={size}>
          <p className="catalog-note">
            Manrope · {size} px · {weight}
          </p>
          <p className="catalog-sample" style={{ fontSize: size, fontWeight: weight }}>
            {text}
          </p>
        </div>
      ))}
    </div>
  ),
};
export const Geometry: Story = {
  name: "Отступы, радиусы и тени",
  render: () => (
    <div className="catalog-stack">
      <div className="catalog-row">
        {[4, 8, 12, 16, 24, 32, 48].map((n) => (
          <div key={n}>
            <div className="catalog-step" style={{ width: n }} />
            {n}
          </div>
        ))}
      </div>
      <div className="catalog-grid">
        <div className="catalog-panel">Карточка · --radius</div>
        <div className="catalog-panel" style={{ boxShadow: "var(--shadow)" }}>
          Поле ввода · --shadow
        </div>
        <div className="catalog-panel floating-surface">Меню · --surface-shadow</div>
      </div>
    </div>
  ),
};
function MotionDemo() {
  const [active, set] = useState(false);
  return (
    <div className="catalog-stack">
      <div className="catalog-row">
        <Button aria-pressed={active} onClick={() => set(!active)}>
          {active ? "Остановить" : "Запустить"}
        </Button>
        <Mark busy={active} />
      </div>
      <p className="catalog-note">
        Нажатие · --press. Появление панели · --reveal. Меню · --menu-reveal. В режиме уменьшенного движения
        знак остаётся неподвижным.
      </p>
      {active && (
        <div className="catalog-panel source-panel" role="status">
          Ищем фрагменты документа…
        </div>
      )}
    </div>
  );
}
export const Motion: Story = { name: "Движение", render: () => <MotionDemo /> };
