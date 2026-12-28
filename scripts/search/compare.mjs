import { execFileSync } from "node:child_process";
import { gzipSync } from "node:zlib";
import { chromium } from "@playwright/test";
import { suites as regression, perf as repeated, matches, transfer, unseen } from "./corpus.mjs";
const fresh = process.argv.includes("--unseen")
  ? unseen
  : process.argv.includes("--transfer")
    ? transfer
    : undefined;
const suites = fresh ? [fresh] : regression;
const perf = fresh ? fresh.docs : repeated;
const browser = await chromium.launch();
try {
  console.log(
    "Chromium",
    browser.version(),
    perf.length,
    "documents",
    perf.flatMap((d) => d.rows).length,
    "fragments",
  );
  for (const engine of ["base", "mini", "orama", "local"]) {
    const js = execFileSync(
      "bun",
      ["build", "scripts/search/" + engine + ".mjs", "--target=browser", "--format=iife", "--minify"],
      { maxBuffer: 3000000 },
    );
    const page = await browser.newPage();
    const cdp = await page.context().newCDPSession(page);
    await page.addScriptTag({ content: js.toString() });
    const totals = { correct: 0, positive: 0, refused: 0, negative: 0 };
    for (const { name, docs, cases } of suites) {
      const results = await page.evaluate(
        ({ docs, cases }) => {
          const find = window.build(docs);
          return cases.map(({ question }) => find(question));
        },
        { docs, cases },
      );
      let correct = 0,
        positive = 0,
        refused = 0;
      cases.forEach((c, i) => {
        const r = results[i];
        if (c.answered) {
          positive++;
          if (matches(c, r)) correct++;
          else if (process.argv.includes("--errors")) console.log(engine, name, c.question, r?.quote ?? "-");
        } else if (!r) refused++;
        else if (process.argv.includes("--errors")) console.log(engine, name, "FALSE", c.question, r.quote);
      });
      console.log(engine, name, correct + "/" + positive, refused + "/" + (cases.length - positive));
      totals.correct += correct;
      totals.positive += positive;
      totals.refused += refused;
      totals.negative += cases.length - positive;
    }
    const heap = async () => {
      await cdp.send("HeapProfiler.collectGarbage");
      return (await cdp.send("Runtime.getHeapUsage")).usedSize;
    };
    await page.evaluate((docs) => {
      window.docs = docs;
    }, perf);
    const before = await heap();
    const times = await page.evaluate(
      (qs) => {
        const builds = [],
          queries = [];
        const median = (list, p = 0.5) => list.sort((a, b) => a - b)[Math.floor(list.length * p)];
        for (let i = 0; i < 5; i++) {
          const start = performance.now();
          window.find = window.build(window.docs);
          builds.push(performance.now() - start);
        }
        for (const q of qs) window.find(q);
        for (let i = 0; i < 100; i++) {
          const start = performance.now();
          window.find(qs[i % qs.length]);
          queries.push(performance.now() - start);
        }
        return { buildMs: median(builds), p50: median(queries), p95: median(queries, 0.95) };
      },
      suites[0].cases.map((c) => c.question),
    );
    console.log(
      engine,
      JSON.stringify({
        ...totals,
        ...times,
        heapKiB: Math.round(((await heap()) - before) / 1024),
        gzip: gzipSync(js).length,
      }),
    );
    await page.close();
  }
} finally {
  await browser.close();
}
