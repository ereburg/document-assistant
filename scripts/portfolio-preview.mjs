import { chromium } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 640 } });
  const local = (path) => pathToFileURL(resolve(path)).href;
  const fonts = ["latin", "cyrillic"]
    .map(
      (subset) =>
        `@font-face{font-family:Manrope;font-weight:200 800;src:url("${local("node_modules/@fontsource-variable/manrope/files/manrope-" + subset + "-wght-normal.woff2")}")}`,
    )
    .join("");
  await page.goto(local("README.md"));
  await page.setContent(`<!doctype html><html lang="ru"><meta charset="utf-8"><style>
 ${fonts}
 *{box-sizing:border-box}
 body{margin:0;background:#102e24;color:#fbfff8;font:600 24px Manrope,sans-serif;letter-spacing:-.01em;word-spacing:.045em}
 header{display:flex;align-items:center;gap:15px;margin:70px 0 0 74px;font-size:34px;letter-spacing:-.025em}
 svg{color:#b6ed91}
 h1{font-size:74px;font-weight:750;line-height:1.04;letter-spacing:-.035em;word-spacing:.06em;margin:84px 0 32px 72px}
 h1 span{color:#b6ed91}
 p{margin-left:76px;color:#d4e4db;line-height:1.45;font-weight:500;font-size:26px}
 footer{position:absolute;bottom:60px;left:76px;font-size:20px;color:#afcbbc;word-spacing:5px}
 figure{position:absolute;left:677px;top:66px;margin:0;width:528px;overflow:hidden;height:680px;transform:rotate(4deg);box-shadow:0 12px 40px #0004}
 img{position:absolute;top:-172px;left:-889px}
 </style><header><svg width="46" height="46" viewBox="-16 -16 32 32">${Array.from({ length: 12 }, (_, i) => `<path d="M0 -5V-14" stroke="currentColor" stroke-width="3.1" transform="rotate(${i * 30})"/>`).join("")}</svg>Контекст</header>
 <h1>Ответ в чате.<br><span>Цитата в PDF.</span></h1>
 <p>Поиск по документам с подсветкой<br>исходной строки даже на скане.</p>
 <footer>TypeScript · Next.js · PostgreSQL · OCR</footer>
 <figure><img alt="Оригинал скана с выделением" src="${local("docs/screenshots/chat-source-light.png")}"></figure></html>`);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await document.images[0].decode();
  });
  await page.screenshot({ path: "public/login/social-preview.png" });
} finally {
  await browser.close();
}
