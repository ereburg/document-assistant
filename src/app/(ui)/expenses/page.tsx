import type { Metadata } from "next";
import { ExpensesBoard } from "@/components/expenses-board";

export const metadata: Metadata = { title: "Расходы" };

export default function ExpensesPage() {
  return <ExpensesBoard />;
}
