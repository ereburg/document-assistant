import { tokenize } from "../../packages/core/lexical";
import { pdfMatch } from "../../packages/core/pdf-match";
// Frozen stage 3 algorithm. One point for each distinct matching query word.
window.build = (docs) => (query) => {
  const terms = new Set(tokenize(query));
  let winner;
  for (const doc of docs) {
    let best = 0;
    for (const row of doc.rows) {
      const words = new Set(tokenize(row.quote));
      let score = 0;
      for (const term of terms) if (words.has(term)) score++;
      if (score <= best || !pdfMatch([doc.pages[row.page - 1].text], row.quote).length) continue;
      best = score;
      if (!winner || score > winner.score) winner = { ...row, score };
    }
  }
  return winner;
};
