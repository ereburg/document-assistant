import type { Page } from "@playwright/test";

// Only the first page contains native text. The second page is a single bitmap.
export async function makeScan(page: Page) {
  await page.setContent(`<style>
    @page{size:600px 800px;margin:0}body{margin:0}section{break-before:page}
    h1{margin:0;padding:60px}img{display:block;width:600px}
    </style><section><h1>Памятка пациента</h1></section><section><img/></section>`);
  await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1500;
    canvas.height = 2000;
    const c = canvas.getContext("2d")!;
    c.fillStyle = "white";
    c.fillRect(0, 0, 1500, 2000);
    c.fillStyle = "#164b41";
    c.fillRect(0, 0, 1500, 222);
    c.fillStyle = "white";
    c.font = "bold 44px Arial";
    c.fillText("СЕВЕРНАЯ    /    ПАМЯТКА", 115, 135);
    c.fillStyle = "#162922";
    c.font = "bold 70px Georgia";
    c.fillText("Правила записи", 115, 425);
    c.fillRect(115, 495, 1270, 3);
    c.font = "48px Arial";
    c.fillText("Регистратура работает ежедневно.", 115, 640);
    c.fillText("Запись открыта до 20:00.", 115, 750);
    c.fillText("Первичный приём длится 30 минут.", 115, 860);
    c.fillText("Для визита понадобится паспорт.", 115, 970);
    c.fillText("Patient information", 115, 1340);
    const img = document.querySelector("img")!;
    img.src = canvas.toDataURL("image/png");
    await img.decode();
  });
  return page.pdf({ printBackground: true, preferCSSPageSize: true });
}
