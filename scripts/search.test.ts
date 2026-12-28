import { test, expect } from "bun:test";
import { buildSearch } from "../apps/browser/search";
import { suites, matches } from "./search/corpus.mjs";

const minimum: Record<string, number> = { questions: 22, paraphrases: 36, holdout: 20, scan: 4 };
for (const { name, docs, cases } of suites) {
  test("Контекст Web · цитаты и отказы · " + name, () => {
    const search = buildSearch(docs);
    let correct = 0;
    for (const item of cases) {
      const [source] = search(item.question);
      if (!item.answered) expect(source, item.question).toBeUndefined();
      else if (source && matches(item, { id: source.id, ...source.hit })) correct++;
    }
    expect(correct).toBeGreaterThanOrEqual(minimum[name]);
  });
}
