import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";

export const metadata: Metadata = { title: "Документы" };

export default function DocumentsPage() {
  return (
    <EmptyState
      title="Документы"
      text="Здесь появится список загруженных PDF, DOCX и Markdown. Пока файлов нет."
    />
  );
}
