import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";

export const metadata: Metadata = { title: "Чат" };

export default function ChatPage() {
  return (
    <EmptyState
      title="Чат"
      text="Задайте вопрос по загруженным документам. Ответ придёт потоком, а под ним будут цитаты на фрагменты."
    />
  );
}
