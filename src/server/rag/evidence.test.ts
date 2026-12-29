import { expect, test } from "bun:test";
import { evidenceFor } from "./evidence";

test("requires evidence for the requested attribute and the priced item", () => {
  for (const [question, unsupported, supported] of [
    ["Сколько стоит приём терапевта?", "Приём терапевта. УЗИ — руб. 500.", "Приём терапевта — руб. 500."],
    [
      "Сколько стоит проявление плёнки?",
      "Приём 3000 руб. Проявление по средам.",
      "Проявление плёнки — 450 ₽.",
    ],
    ["Какой размер залога?", "Вход 100 ₽. Залог возвращается за неделю.", "Депозит 5000 рублей."],
    ["Какой ИНН?", "Телефон 4951234567", "ИНН 7701234567"],
    ["Что насчёт МРТ?", "Есть кабинет УЗИ.", "Магнитно-резонансная томография по записи."],
    ["Какой срок гарантии?", "Доставка за 3 дня", "Гарантия до двух лет."],
    ["Приём в субботу?", "По будням", "Ежедневно с 9 часов"],
  ]) {
    const supports = evidenceFor(question);
    expect(supports(unsupported, null, "service.md")).toBe(false);
    expect(supports(supported, null, "service.md")).toBe(true);
  }
});
