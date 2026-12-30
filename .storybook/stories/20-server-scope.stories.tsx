import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { DocumentScopeButton } from "@context/ui/document-scope";
import { ScopePanel } from "@/widgets/conversation/ui/document-scope";

export default { title: "Сценарии/Область поиска Server" } satisfies Meta;

const documents = ["Договор.pdf", "Приложение к договору.docx"].map((title, i) => ({
  id: String(i),
  title,
  demo: false,
  status: "ready" as const,
  sizeBytes: 1200,
  createdAt: "2026-12-30",
  pageCount: null,
  processedChunks: 1,
  totalChunks: 1,
  error: null,
  mime: i ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf",
}));

function Selection({ empty = false }: { empty?: boolean }) {
  const [ids, setIds] = useState<string[]>([]);
  const [open, show] = useState(true);
  const [action, report] = useState("");
  return (
    <div className="catalog-panel catalog-stack">
      <p className="catalog-note">
        {empty
          ? "Попробуйте добавить документ или перейти к примерам. В демонстрации выбор файла имитируется."
          : "Выберите документы для поиска или вернитесь к поиску по всему разделу."}
      </p>
      <DocumentScopeButton
        label={ids.length ? "Выбрано · " + ids.length : "Мои документы"}
        open={open}
        onClick={() => show(true)}
      />
      <p role="status">{action}</p>
      {open && (
        <ScopePanel
          space="personal"
          documents={empty ? [] : documents}
          ids={ids}
          close={() => show(false)}
          addDocument={() => report("Откроется выбор файла на устройстве.")}
          switchLibrary={() => report("Откроется чат по примерам.")}
          change={(next) => {
            setIds(next);
            report(next.length ? "Выбрано файлов: " + next.length : "Поиск по всему разделу");
          }}
        />
      )}
    </div>
  );
}

export const EmptyPersonalScope: StoryObj = {
  name: "Пока нет своих документов",
  render: () => <Selection empty />,
};
export const PersonalScope: StoryObj = { name: "Выбор файлов для поиска", render: () => <Selection /> };
