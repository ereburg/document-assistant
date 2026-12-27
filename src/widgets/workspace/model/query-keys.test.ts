import { expect, it } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { historyKeys } from "@/entities/chat";
import { documentKeys } from "@/entities/document";
import { usageKey } from "@/entities/usage";

it("isolates list invalidation from open documents, scans, costs and history", async () => {
  const client = new QueryClient();
  const keys = [
    documentKeys.list,
    documentKeys.detail("a/b"),
    documentKeys.ocr("a/b", 1),
    documentKeys.ocr("a/b", 2),
    usageKey,
    historyKeys.search(""),
    historyKeys.search("отчёт"),
  ];
  keys.forEach((key, i) => client.setQueryData(key, i));
  expect(documentKeys.detail("a/b")[1]).toBe("/api/documents/a%2Fb");
  expect(documentKeys.ocr("a/b", 2)[1]).toBe("/api/documents/a%2Fb/ocr?page=2");
  expect(client.getQueryCache().getAll()).toHaveLength(keys.length);
  const invalid = () => keys.filter((key) => client.getQueryState(key)?.isInvalidated);
  await client.invalidateQueries({ queryKey: documentKeys.list, exact: true });
  expect(invalid()).toEqual([documentKeys.list]);
  await client.invalidateQueries({ queryKey: historyKeys.all });
  expect(invalid()).toEqual([documentKeys.list, historyKeys.search(""), historyKeys.search("отчёт")]);
  client.clear();
});
