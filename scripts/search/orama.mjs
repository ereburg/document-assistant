import { create, insertMultiple, search } from "@orama/orama";
import { terms, rows } from "./terms.mjs";
window.build = (docs) => {
  const db = create({
    schema: { quote: "string" },
    components: { tokenizer: { language: "russian", tokenize: terms } },
  });
  const list = rows(docs);
  insertMultiple(
    db,
    list.map(({ quote }, i) => ({ id: String(i), quote })),
  );
  return (q) => (terms(q).length ? list[search(db, { term: q, limit: 1 }).hits[0]?.id] : undefined);
};
