import { expect, test } from "bun:test";
import { neighbors } from "./passage";

test("контекст ограничен ближайшими фрагментами на той же странице", () => {
  const text = "Заголовок. Вводная часть. Ответ! После ответа. Подпись.";
  expect(neighbors({ text }, "Ответ!")).toEqual({ before: "Вводная часть.", after: "После ответа." });
  expect(neighbors({ text }, "Заголовок.")).toEqual({ before: undefined, after: "Вводная часть." });
  expect(neighbors({ text }, "Подпись.")).toEqual({ before: "После ответа.", after: undefined });
});

test("нет кнопки для одиночной, неоднозначной или неизвестной цитаты", () => {
  for (const text of ["Ответ.", "Ответ. Другой текст. Ответ.", "Без совпадений."])
    expect(neighbors({ text }, "Ответ.")).toBeUndefined();
});

test("восстановленные фрагменты и длинные соседние абзацы", () => {
  const fragments = ["## Стоимость", "Сумма. В рублях.", "Длинный абзац ".repeat(100)];
  const context = neighbors({ text: fragments.join("\n"), chunks: fragments }, fragments[1]);
  expect(context?.before).toBe("Стоимость");
  expect(context?.after).toEndWith("…");
  expect(context?.after?.length).toBeLessThanOrEqual(201);
});
