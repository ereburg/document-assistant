import { test, expect } from "bun:test";
import { buildSearch } from "../apps/browser/search";
import { suites, matches, transfer, unseen } from "./search/corpus.mjs";

for (const { name, docs, cases } of [...suites, transfer]) {
  test("Контекст Web · цитаты и отказы · " + name, () => {
    const search = buildSearch(docs);
    for (const item of cases) {
      const [source] = search(item.question);
      if (!item.answered) expect(source, item.question).toBeUndefined();
      else expect(!!source && matches(item, { id: source.id, ...source.hit }), item.question).toBe(true);
    }
  });
}

test("Контекст Web · контрольная выборка после фиксации правил", () => {
  const search = buildSearch(unseen.docs);
  let correct = 0,
    refused = 0;
  for (const item of unseen.cases) {
    const [source] = search(item.question);
    if (!item.answered) {
      if (!source) refused++;
    } else if (source && matches(item, { id: source.id, ...source.hit })) correct++;
  }
  expect(correct).toBeGreaterThanOrEqual(19);
  expect(refused).toBeGreaterThanOrEqual(5);
});
