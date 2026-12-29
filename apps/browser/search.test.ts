import { test, expect } from "bun:test";
import { selectChoice, questionFor, withoutDocument, empty } from "./model";
import { buildSearch } from "./search";
const files = [
  "Первичный приём длится 30 минут. Запись открыта ежедневно.",
  "Терапевт, первичный приём — 2 400 ₽. Терапевт, повторный приём — 1 900 ₽.",
].map((text, i) => ({ id: String(i), pages: [{ text }], file: new File([text], "file.pdf") }));
test("словоформы, область и контекст последнего ответа", () => {
  const ask = buildSearch(files);
  expect(ask("Время записи?")[0]?.hit.quote).toContain("ежедневно");
  const question = "Сколько стоит первичный прием терапевта?";
  const first = questionFor(files, question);
  expect(first.source?.hit.quote).toContain("2 400");
  expect(ask(question, "0")).toEqual([]);
  expect(ask("Сколько стоит приём кардиолога?")).toEqual([]);
  expect(ask("А повторный?", undefined, first)[0]?.hit.quote).toContain("1 900");
  expect(ask("А телефон?", undefined, first)).toEqual([]);
  expect(ask("А повторный?", "0", first)).toEqual([]);
  expect(ask("Приём", "gone")).toEqual([]);
});
test("обзор сохраняет проверяемые цитаты, удаление обновляет индекс и историю", () => {
  const turn = questionFor(files, "О чём документы?");
  expect(turn.additionalSources?.[0].id).toBe("1");
  expect(questionFor(files, "Краткий обзор", "1").additionalSources?.[0].id).toBe("1");
  const data = withoutDocument(
    { ...empty, documents: files, chats: [{ id: "c", updated: 0, turns: [turn] }] },
    "1",
  );
  expect(data.chats).toEqual([]);
  expect(questionFor(data.documents, "Сколько стоит первичный приём?").source).toBeUndefined();
});

test("цена и уточнение относятся к той же услуге, а не к соседней строке", () => {
  const local = [
    {
      id: "costs",
      file: new File([], "costs.pdf"),
      pages: [
        {
          text: "Первичный приём хирурга — 2 000 ₽. Повторный приём терапевта — 1 800 ₽. Консультация стоматолога длится 40 минут.",
        },
      ],
    },
  ];
  const first = questionFor(local, "Стоимость первичного приёма хирурга?");
  expect(first.source?.hit.quote).toContain("2 000");
  expect(questionFor(local, "А повторный?", undefined, first).source).toBeUndefined();
  expect(questionFor(local, "Цена консультации стоматолога?").source).toBeUndefined();
  expect(questionFor(local, "Сколько стоит первичный приём терапевта?").source).toBeUndefined();
});

test("форматы графика и срока, валюта перед суммой, в том числе в старом индексе", () => {
  for (const [question, text] of [
    ["Когда работает касса?", "Касса работает по будням."],
    ["Когда работает касса?", "Касса работает с 9 до 18."],
    ["Когда поступает возврат?", "Возврат поступает в течение 14 дней."],
    ["Сколько стоит приём терапевта?", "Приём терапевта — рублей 500."],
    ["Сколько стоит приём терапевта?", "Приём терапевта — руб. 500."],
  ]) {
    const page = { text, chunks: text.split(/(?<=\.)\s+/) };
    const search = buildSearch([{ id: "doc", pages: [page] }]);
    expect(search(question)[0]?.hit.quote, text).toBe(text);
  }
  const search = buildSearch([
    { id: "doc", pages: [{ text: "Касса работает в зале 9. Приём терапевта — кабинет 500." }] },
  ]);
  expect(search("Когда работает касса?")).toEqual([]);
  expect(search("Сколько стоит приём терапевта?")).toEqual([]);
});

test("дата, цена и адрес должны подтверждаться в самой цитате", () => {
  const ask = buildSearch([
    {
      id: "school",
      pages: [{ text: "Договор действует до 6 мая 2028 года. Аренда стоит 2 900 ₽. Номер договора 987654." }],
    },
  ]);
  expect(ask("До какого числа действует договор?")[0]?.hit.quote).toContain("6 мая");
  expect(ask("Телефон по договору?")).toEqual([]);
  expect(ask("Какая цена договора?")).toEqual([]);
  expect(ask("Адрес аренды?")).toEqual([]);
});

const bills = ["Итого к оплате за сентябрь — 3 480 ₽.", "Итого к оплате за октябрь — 4 120 ₽."].map(
  (text, index) => ({
    id: "bill" + index,
    file: new File([], "Квитанция.pdf"),
    pages: [{ text }],
  }),
);
const payment = "Сколько всего к оплате?";
test("одинаковые имена файлов · выбор без догадок и уточнение по месяцу", () => {
  const turn = questionFor(bills, payment);
  expect(turn.source).toBeUndefined();
  expect(turn.choices?.map((c) => c.id)).toEqual(["bill0", "bill1"]);
  expect(questionFor([...bills].reverse(), payment)).toEqual(turn);
  expect(questionFor(bills, "А за октябрь?", undefined, turn).source?.id).toBe("bill1");
  expect(questionFor(bills, "Сколько к оплате за ноябрь?").source).toBeUndefined();
  expect(questionFor(bills, payment, "bill0").source?.id).toBe("bill0");
  const chat = { id: "c", turns: [turn], updated: 0 };
  const chosen = selectChoice(chat, 0, turn.choices![1]);
  expect(chosen.scope).toBe("bill1");
  expect(chosen.turns[0].source?.hit.quote).toContain("4 120");
  expect(selectChoice(chosen, 0).scope).toBeUndefined();
  expect(withoutDocument({ ...empty, documents: bills, chats: [chat] }, "bill0").chats).toEqual([]);
});
test("удаление другой квитанции сохраняет выбранную цитату и убирает устаревшие варианты", () => {
  const turn = questionFor(bills, payment);
  const source = turn.choices![1];
  const chosen = selectChoice({ id: "c", turns: [turn], updated: 0 }, 0, source);
  const data = { ...empty, documents: bills, chats: [chosen] };
  const kept = withoutDocument(data, "bill0").chats[0];
  expect(kept.scope).toBe("bill1");
  expect(kept.turns[0].source).toEqual(source);
  expect(kept.turns[0].choices).toBeUndefined();
  expect(withoutDocument(data, "bill1").chats).toEqual([]);
  expect(chosen.turns[0].choices).toHaveLength(2);
});
test("разные страницы одного файла, повтор копии и одинаковое совпадение на одной странице", () => {
  const combined = { ...bills[0], pages: bills.flatMap((b) => b.pages) };
  const turn = questionFor([combined], payment, combined.id);
  expect(turn.choices?.map((c) => c.hit.page)).toEqual([1, 2]);
  const chat = { id: "x", turns: [turn], updated: 0, scope: combined.id };
  expect(selectChoice(selectChoice(chat, 0, turn.choices![0]), 0).scope).toBe(combined.id);
  const copies = [bills[0], { ...bills[0], id: "copy" }];
  expect(buildSearch(copies)(payment)).toHaveLength(1);
  expect(
    buildSearch([{ id: "a", pages: [{ text: (bills[0].pages[0].text + " ").repeat(2) }] }])(payment),
  ).toHaveLength(0);
});

test("два разных тарифа не зависят от длины текста и регистра вопроса", () => {
  const docs = ["Билет стоит 500 рублей.", "Цена билета — 650 ₽ для посетителей на весь день."].map(
    (text, i) => ({ id: String(i), pages: [{ text }] }),
  );
  expect(buildSearch(docs)("Сколько стоит БИЛЕТ?")).toHaveLength(2);
  expect(buildSearch(docs)("Сколько стоит билет на поезд?")).toHaveLength(0);
});
test("название места на странице не заменяет услугу, которой нет в документе", () => {
  const search = buildSearch([
    {
      id: "park",
      pages: [
        {
          text: "Оранжерея «Северный сад» открыта для прогулок со вторника по воскресенье. Входной билет стоит 350 рублей, экскурсия с садовником стоит 900 рублей.",
        },
      ],
    },
    {
      id: "books",
      pages: [{ text: "Ремонт обложки стоит 1200 рублей, а тиснение инициалов стоит 400 рублей." }],
    },
  ]);
  expect(search("Сколько стоит входной билет в оранжерею?")[0]?.hit.quote).toContain("350");
  expect(search("Сколько стоит аренда оранжереи на свадьбу?")).toEqual([]);
});

test("название документа важнее случайного упоминания одного слова на другой странице", () => {
  const docs = [
    {
      id: "file",
      pages: [
        { text: "Памятка пациента" },
        { text: "СЕВЕРНАЯ / ПАМЯТКА Правила записи Регистратура работает ежедневно." },
      ],
    },
  ];
  const hits = buildSearch(docs)("Памятка пациента");
  expect(hits.map((h) => h.hit.page)).toEqual([1]);
});

test("два одноимённых отчёта не подменяют данные за квартал годовыми и наоборот", () => {
  const reports = ["Выручка за квартал составила 17 431 рубль.", "Выручка за год составила 8 841 рубль."].map(
    (text, i) => ({ id: String(i), pages: [{ text }], file: new File([text], "Отчёт.pdf") }),
  );
  const ask = buildSearch(reports);
  const quarterly = "Какая выручка за квартал?";
  const yearly = "Какая выручка за год?";
  expect(ask(quarterly).map((c) => c.id)).toEqual(["0"]);
  expect(ask(yearly).map((c) => c.id)).toEqual(["1"]);
  expect(ask(quarterly, "1")).toEqual([]);
  expect(ask(yearly, "0")).toEqual([]);
  const text = "Показатели за квартал.\n  Выручка составила 17 431 рубль.";
  const headed = buildSearch([{ id: "doc", pages: [{ text }] }]);
  expect(headed(quarterly)[0]?.hit.quote).toBe(text);
  expect(headed(yearly)).toEqual([]);
  const monthly = "Показатели за квартал. Выручка в январе составила 100 рублей.";
  expect(buildSearch([{ id: "doc", pages: [{ text: monthly }] }])(quarterly)).toEqual([]);
  const previous = questionFor(reports, quarterly, "0");
  expect(ask("Поясни", "1", previous)).toEqual([]);
});
