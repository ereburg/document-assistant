import routes from "../eval/routes.json";
import exhibitions from "../eval/exhibitions.json";
import clubs from "../eval/clubs.json";
import ambiguity from "../eval/ambiguity.json";
import { test, expect } from "bun:test";
import { buildSearch } from "../apps/browser/search";
import { suites, matches, transfer, unseen } from "./search/corpus.mjs";

for (const { name, docs, cases } of [...suites, transfer, unseen]) {
  test("Контекст Web · цитаты и отказы · " + name, () => {
    for (const corpus of [docs, [...docs].reverse()]) {
      const search = buildSearch(corpus);
      for (const item of cases) {
        const hits = search(item.question);
        expect(hits.length, item.question).toBe(item.answered ? 1 : 0);
        const [source] = hits;
        if (item.answered) expect(matches(item, { id: source.id, ...source.hit }), item.question).toBe(true);
      }
    }
  });
}

for (const [title, group] of [
  ["Мастерские", ambiguity],
  ["Клубы", clubs],
  ["Выставки", exhibitions],
] as const) {
  test(title + " · варианты, время и отказы", () => {
    for (const docs of [group.docs, [...group.docs].reverse()]) {
      const search = buildSearch(docs);
      for (const { q, expected } of group.cases) {
        const hits = search(q);
        expect(
          hits.map((h) => h.id),
          q,
        ).toEqual(expected.map((e) => e.id));
        for (const [i, answer] of expected.entries()) expect(hits[i].hit.quote, q).toContain(answer.phrase);
      }
    }
  });
}

test("маршруты · длительность не задаёт час закрытия, расписание не подтверждает сезон", () => {
  for (const docs of [routes.docs, [...routes.docs].reverse()]) {
    const search = buildSearch(docs);
    let correct = 0;
    for (const { q, expected } of routes.cases) {
      const hits = search(q);
      // A missed paraphrase must never be replaced by an unrelated price.
      for (const { id, hit } of hits)
        expect(
          expected.some((e) => id === e.id && hit.quote.includes(e.phrase)),
          q,
        ).toBe(true);
      if (
        hits.length === expected.length &&
        expected.every((e) => hits.some((h) => h.id === e.id && h.hit.quote.includes(e.phrase)))
      )
        correct++;
    }
    expect(correct).toBeGreaterThanOrEqual(11);
  }
});
