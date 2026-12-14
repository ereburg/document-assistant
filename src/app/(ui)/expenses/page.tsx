import type { Metadata } from "next";
import { EmptyState } from "@/components/empty-state";

export const metadata: Metadata = { title: "Расходы" };

export default function ExpensesPage() {
  return (
    <EmptyState
      title="Расходы"
      text="Здесь будет сумма за день и за всё время, разбивка по провайдерам и типам запросов."
    />
  );
}
