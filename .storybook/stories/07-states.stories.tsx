import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useId, useState } from "react";
import { Files } from "lucide-react";
import { Avatar, Badge, Tabs, tabPanel, Progress, EmptyState } from "@/shared/ui/states";
import { Button } from "@/shared/ui/button";
import "../../apps/browser/workspace.css";
import { DocumentSkeleton } from "@/shared/ui/context/skeleton";
import { Spinner } from "@/shared/ui/spinner";
import { ResourceError } from "@/shared/ui/context/resource-error";
import { FileList } from "@/shared/ui/files";
import { DocumentCard } from "@/views/documents/ui/documents-browser";
import { LocalFileCard } from "../../apps/browser/controls";
export default { title: "Состояния/Библиотека" } satisfies Meta;
type Story = StoryObj;
export const Blank: Story = {
  name: "Пока нет документов",
  render: () => (
    <EmptyState
      icon={<Files />}
      heading="Добавьте первый документ"
      description="Подойдут PDF, DOCX и Markdown до 10 МБ."
    />
  ),
};
export const Loading: Story = {
  name: "Получение списка",
  render: () => (
    <div className="catalog-stack">
      <div className="catalog-row">
        <Spinner />
        Загружаем документы…
      </div>
      {[0, 1, 2].map((n) => (
        <DocumentSkeleton key={n} />
      ))}
    </div>
  ),
};
function Retry() {
  const [ok, set] = useState(false);
  return ok ? (
    <p role="status">Список обновлён</p>
  ) : (
    <ResourceError message="Не удалось загрузить документы." retry={() => set(true)} />
  );
}
export const Offline: Story = { name: "Ошибка и повтор", render: () => <Retry /> };
const contract = {
  id: "contract",
  title: "Регламент_оказания_медицинских_услуг_и_предварительной_записи_на_следующий_календарный_год.pdf",
  demo: false,
  status: "ready" as const,
  sizeBytes: 145000,
  pageCount: 2,
  mime: "application/pdf",
  createdAt: "2026-12-01T10:00:00Z",
  error: null,
  totalChunks: 10,
  processedChunks: 10,
};
export const LongName: Story = {
  name: "Длинное имя файла",
  render: () => <DocumentCard row={contract} remove={() => {}} refresh={() => {}} />,
};

function FileExample({ dark }: { dark: boolean }) {
  const [message, setMessage] = useState("");
  const doc = {
    id: "local",
    file: new File([], contract.title, { type: contract.mime }),
    pages: [{ text: "Начало" }, { text: "Окончание" }],
  };
  return (
    <div className="catalog-stack">
      <p className="catalog-note">Тестовые документы. Действия в меню не изменяют файлы.</p>
      <div className="catalog-grid">
        <section aria-label="Web" className={`catalog-panel catalog-actions web frame ${dark ? "dark" : ""}`}>
          <h2>Web</h2>
          <div className="library-content">
            <FileList label="Мои документы">
              <LocalFileCard
                doc={doc}
                open={() => setMessage("Открыт локальный документ")}
                ask={() => setMessage("Вопрос по договору")}
                remove={() => setMessage("Запрос на удаление")}
              />
            </FileList>
          </div>
        </section>
        <section aria-label="Server" className="catalog-panel catalog-actions">
          <h2>Server</h2>
          <FileList label="Список документов">
            <DocumentCard row={contract} refresh={() => {}} remove={() => setMessage("Запрос на удаление")} />
            <DocumentCard
              row={{
                ...contract,
                id: "demo",
                demo: true,
                title: "Памятка пациента.pdf",
                status: "embedding",
                processedChunks: 6,
              }}
              refresh={() => {}}
              remove={() => {}}
            />
          </FileList>
        </section>
      </div>
      <output>{message}</output>
    </div>
  );
}
export const FileParity: Story = {
  name: "Карточки файлов Web и Server",
  render: (_, context) => <FileExample dark={context.globals.theme === "dark"} />,
};

function StatesExample({ local, dark }: { local: boolean; dark: boolean }) {
  const id = useId();
  const [value, set] = useState("current");
  const [progress, update] = useState<number | null>(null);
  const name = local ? "Web" : "Server";
  return (
    <section
      aria-label={name}
      className={`catalog-panel catalog-actions ${local ? "web frame" : ""} ${dark ? "dark" : ""}`}
    >
      <h2>{name}</h2>
      <Tabs
        panelId={id}
        label="Документы"
        value={value}
        onChange={set}
        items={[
          { value: "current", label: "Текущие" },
          { value: "others", label: local ? "Примеры" : "Архив" },
        ]}
      />
      <div {...tabPanel(id, value)} className="catalog-stack">
        {value === "current" ? (
          <>
            <div className="catalog-row">
              <Avatar name={local ? "Контекст" : "Анна Орлова"} decorative>
                {local ? <Files /> : undefined}
              </Avatar>
              <strong>{local ? "На устройстве" : "Анна Орлова"}</strong>
            </div>
            <div className="catalog-row">
              <span>Памятка.pdf</span>
              <Badge tone={progress === 100 ? "success" : "neutral"}>
                {progress === null ? "Подготовка" : progress === 100 ? "Готов" : progress + "%"}
              </Badge>
            </div>
            <Progress aria-label="Обработка документа" value={progress} />
            {progress === null && <DocumentSkeleton />}
            <Button
              variant="outline"
              onClick={() => update((p) => (p === null ? 0 : p === 100 ? null : p + 25))}
            >
              {progress === null ? "Запустить" : progress === 100 ? "Сначала" : "Дальше"}
            </Button>
          </>
        ) : (
          <EmptyState
            icon={<Files />}
            heading={local ? "Нет примеров" : "Архив пуст"}
            description={
              local ? "Откройте пример, чтобы увидеть его здесь." : "Здесь появятся архивные документы."
            }
          />
        )}
      </div>
    </section>
  );
}
export const StateParity: Story = {
  name: "Вкладки и обработка Web и Server",
  render: (_, context) => (
    <div className="catalog-stack">
      <p className="catalog-note">Тестовые данные. Переключайте разделы и меняйте ход обработки вручную.</p>
      <div className="catalog-grid">
        {[true, false].map((local) => (
          <StatesExample key={String(local)} local={local} dark={context.globals.theme === "dark"} />
        ))}
      </div>
    </div>
  ),
};
