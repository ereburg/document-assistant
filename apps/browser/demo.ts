import { examples, questionFor, type DocumentItem, type Library, type Chat } from "./model";
import { ingest } from "./pdf";
import { scenarios, type Scenario } from "./scenarios";

const samples = {
  receipt: "Квитанция.pdf",
  rental: "Договор аренды.pdf",
  september: "Квитанция за сентябрь.pdf",
  october: "Квитанция за октябрь.pdf",
};
async function samplePdf(id: keyof typeof samples): Promise<DocumentItem> {
  const response = await fetch("./" + id + ".pdf");
  if (!response.ok) throw Error("Пример недоступен. Проверьте офлайн-ресурсы.");
  const name = samples[id];
  const file = new File([await response.blob()], name, { type: "application/pdf" });
  // Use the ordinary PDF reader. No answers or pre-selected coordinates are stored.
  const doc = await ingest(file, () => {}, new AbortController().signal);
  const prompt =
    id === "september"
      ? "Сколько к оплате за сентябрь?"
      : id === "october"
        ? "Сколько к оплате за октябрь?"
        : scenarios.find((s) => s.id === id)!.question;
  return { ...doc, id, prompt };
}

export async function demonstration(data: Library, scenario: Scenario) {
  const { id, question } = scenario;
  const documents = [...data.documents];
  const find = (key: string) => documents.find((d) => d.id === key);
  if ((id === "scan" || id === "overview") && !find("scan")) {
    for (const sample of await examples()) if (!find(sample.id)) documents.push(sample);
  }
  // Request additional files only on demand. A personal document
  // with similar wording must never appear in a synthetic example.
  const keys =
    id === "compare"
      ? (["september", "october"] as const)
      : id === "overview"
        ? (["receipt", "rental", "scan"] as const)
        : ([id === "missing" ? "rental" : id] as const);
  const selected: DocumentItem[] = [];
  for (const key of keys) {
    let doc = find(key);
    if (!doc) {
      if (key === "scan") throw Error("Пример недоступен");
      doc = await samplePdf(key);
      documents.push(doc);
    }
    selected.push(doc);
  }
  const scope = selected.length === 1 ? selected[0].id : undefined;
  const turn = questionFor(selected, question, scope);
  const chat: Chat = {
    space: "examples",
    id: crypto.randomUUID(),
    scope,
    updated: Date.now(),
    turns: [turn],
  };
  return { documents, chat };
}
