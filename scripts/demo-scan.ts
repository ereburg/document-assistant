// Run on Node with scripts/register-alias.mjs. Only the second page is an image.
import { handoutPage } from "@context/core/demo-scan";
import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { parseDocument } from "../src/server/ingest/parse";
import { ocrLayer, type OcrLayer } from "../src/entities/document";

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setContent(
    `<style>@page{size:600px 800px;margin:0}body{margin:0}section{padding:80px 55px;color:#245246;font:20px/1.6 Arial}img{display:block;width:600px;break-before:page}</style><section>СЕВЕРНАЯ · СЕТЬ КЛИНИК<h1>Лаборатория</h1>Справочник посетителя<p>Где получить заключение, см. на второй странице.</p></section><img>`,
  );
  await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1800;
    canvas.height = 2400;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(3, 3);
    ctx.fillStyle = "#fffefa";
    ctx.fillRect(0, 0, 600, 800);
    ctx.fillStyle = "#245246";
    ctx.font = "bold 20px Arial";
    ctx.fillText("СЕВЕРНАЯ", 58, 84);
    ctx.font = "13px Arial";
    ctx.fillText("СЕТЬ КЛИНИК", 58, 107);
    ctx.fillRect(58, 132, 484, 1);
    ctx.fillStyle = "#293330";
    ctx.font = "bold 32px Georgia";
    ctx.fillText("Памятка пациента", 58, 195);
    ctx.font = "18px Arial";
    ctx.fillText("Информация для посетителей клиники «Северная»", 58, 236);
    ctx.font = "bold 21px Georgia";
    ctx.fillText("01. Личный кабинет", 58, 313);
    ctx.fillText("02. Выдача результатов.", 58, 477);
    ctx.font = "19px Arial";
    ctx.fillText("Электронная копия заключения доступна", 58, 355);
    ctx.fillText("после завершения исследования.", 58, 384);
    ctx.fillText("Результаты анализов выдают в кабинете 214", 58, 522);
    ctx.fillText("на втором этаже.", 58, 552);
    ctx.fillText("Для получения бумажной копии предъявите", 58, 618);
    ctx.fillText("документ, удостоверяющий личность.", 58, 648);
    ctx.fillRect(58, 690, 484, 1);
    ctx.font = "14px Arial";
    ctx.fillText("Клиника «Северная»", 58, 720);
    ctx.fillText("2 / 2", 508, 720);
    ctx.translate(433, 715);
    ctx.rotate(-0.27);
    ctx.strokeStyle = ctx.fillStyle = "#4174ac99";
    ctx.beginPath();
    ctx.arc(0, 0, 49, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = "bold 11px Arial";
    ctx.textAlign = "center";
    ctx.fillText("СЕВЕРНАЯ", 0, -9);
    ctx.fillText("КЛИНИКА", 0, 16);
    const img = document.querySelector("img")!;
    img.src = canvas.toDataURL();
    await img.decode();
  });
  const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: true });
  let layer: OcrLayer | undefined;
  const pages = await parseDocument(new Uint8Array(pdf), "pdf", async (n, _, ocr) => {
    if (n === 2 && ocr) layer = ocr;
  });
  console.log(pages);
  if (!layer || !pages[1]?.text.includes("кабинете 214")) throw Error("Check scan recognition");
  const reviewed = handoutPage(ocrLayer.parse(layer));
  pages[1] = { ...pages[1], text: reviewed.text };
  layer = reviewed.layer;
  await writeFile("eval/demo/results.pdf", pdf);
  await writeFile(
    "eval/demo/results.json",
    JSON.stringify({ sha256: createHash("sha256").update(pdf).digest("hex"), pages, layer }) + "\n",
  );
} finally {
  await browser.close();
}
