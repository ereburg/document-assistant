import MiniSearch from "minisearch";
import { terms, rows } from "./terms.mjs";
window.build = (docs) => {
  const index = new MiniSearch({ fields: ["quote"], tokenize: terms });
  const list = rows(docs);
  index.addAll(list.map(({ quote }, id) => ({ quote, id })));
  return (q) => list[index.search(q)[0]?.id];
};
