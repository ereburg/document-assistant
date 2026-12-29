export const scenarios = [
  { id: "receipt", title: "Сумма в квитанции", question: "Сколько всего к оплате?" },
  { id: "compare", title: "Две квитанции", question: "Сколько к оплате?" },
  { id: "rental", title: "Срок договора", question: "До какого числа действует договор?" },
  { id: "overview", title: "Три документа", question: "Обзор документов" },
  { id: "scan", title: "Текст на скане", question: "Где получить результаты анализов?" },
  { id: "missing", title: "Если ответа нет", question: "Какой телефон указан в договоре?" },
] as const;
export type Scenario = (typeof scenarios)[number];

export const demoIds = new Set(["scan", "tarify", "pravila", "receipt", "rental", "september", "october"]);
