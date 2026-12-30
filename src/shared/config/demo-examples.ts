import { Coins, Phone, ScanText } from "lucide-react";
import { firstQuestion } from "./first-question";
export const demoExamples = [
  {
    question: firstQuestion,
    title: "Выдача результатов",
    label: "Скан PDF",
    Icon: ScanText,
  },
  { question: "Сколько стоит приём невролога?", title: "Стоимость приёма", label: "Тарифы", Icon: Coins },
  {
    question: "Какой телефон у регистратуры?",
    title: "Телефон регистратуры",
    label: "Нет данных",
    missing: true,
    Icon: Phone,
  },
];
