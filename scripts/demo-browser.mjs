// Regenerate synthetic, text-only PDFs with Node and Playwright's local Chromium.
import { chromium } from "@playwright/test";

const examples = {
  receipt: {
    title: "Квитанция",
    subtitle: "Мастерская «Линия» · Печать и переплёт",
    fact: "Итого к оплате — 3 480 ₽.",
    entries: ["Печать каталога — 2 400 ₽.", "Переплёт — 850 ₽.", "Упаковка — 230 ₽."],
    note: "Оплатить заказ можно при получении.",
  },
  september: {
    title: "Квитанция за сентябрь",
    subtitle: "Коворкинг «Полюс» · Рабочее место",
    fact: "Итого к оплате за сентябрь — 3 480 ₽.",
    entries: ["Рабочее место — 3 000 ₽.", "Переговорная — 400 ₽.", "Печать — 80 ₽."],
    note: "Оплатить до 10 октября 2027 года.",
  },
  october: {
    title: "Квитанция за октябрь",
    subtitle: "Коворкинг «Полюс» · Рабочее место",
    fact: "Итого к оплате за октябрь — 4 120 ₽.",
    entries: ["Рабочее место — 3 000 ₽.", "Переговорная — 1 000 ₽.", "Печать — 120 ₽."],
    note: "Оплатить до 10 ноября 2027 года.",
  },
  rental: {
    title: "Договор аренды",
    subtitle: "Студия «Контур» · Аренда оборудования",
    fact: "Договор действует до 15 октября 2027 года.",
    entries: [
      "Дата подписания — 1 сентября 2027 года.",
      "Комплект включает проектор и экран.",
      "Продление согласуется письменно.",
    ],
    note: "Оборудование возвращают по акту.",
  },
};
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const [id, doc] of Object.entries(examples)) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(id)) continue;
    await page.setContent(`<!doctype html><html lang="ru"><meta charset="UTF-8"><title>${doc.title}</title>
    <style>
      @page {size:600px 760px;margin:0}
      body {margin:54px;color:#21362e;font:18px/1.5 Arial,sans-serif}
      header,footer {color:#356b50;font:bold 13px Arial;letter-spacing:1px}
      header {border-bottom:2px solid #356b50;padding-bottom:24px}
      h1 {font: bold 40px Georgia;margin:44px 0 8px}
      h2 {font:16px Arial;color:#576c60;margin:0 0 50px}
      p {margin:0;padding:16px 0;border-bottom:1px solid #d9e3dc}
      strong {display:block;background:#e9f4e9;padding:20px 14px;margin:28px 0 18px;font-size:19px}
      footer {position:absolute;bottom:48px}
    </style>
    <header>КОНТЕКСТ  /  ПРИМЕР</header>
    <h1>${doc.title}</h1><h2>${doc.subtitle}</h2>
    <strong>${doc.fact}</strong>
    ${doc.entries.map((line) => "<p>" + line + "</p>").join("")}
    <p>${doc.note}</p>
    <footer>Все данные вымышлены</footer></html>`);
    await page.pdf({ path: "eval/demo/" + id + ".pdf", printBackground: true, preferCSSPageSize: true });
  }
} finally {
  await browser.close();
}
