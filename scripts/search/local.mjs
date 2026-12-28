import { buildSearch } from "../../apps/browser/search.ts";
window.build = (docs) => {
  const search = buildSearch(docs);
  return (q) => {
    const source = search(q)[0];
    if (source) return { id: source.id, ...source.hit };
  };
};
