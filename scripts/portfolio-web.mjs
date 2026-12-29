// Run against the local Vite preview. All results stay in .cache for review.
import { chromium, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const dir = ".cache/portfolio-web";
const local = (path) => pathToFileURL(resolve(path)).href;
const desktop = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };
await mkdir(dir + "/raw", { recursive: true });
const browser = await chromium.launch();

async function record(mobile) {
  const size = mobile ? phone : desktop;
  const name = mobile ? "phone" : "desktop";
  const context = await browser.newContext({
    viewport: size,
    isMobile: mobile,
    hasTouch: mobile,
    locale: "ru-RU",
    colorScheme: mobile ? "dark" : "light",
    recordVideo: { dir: dir + "/raw", size },
  });
  const page = await context.newPage();
  const video = page.video();
  const button = (label) => page.getByRole("button", { name: label, exact: typeof label === "string" });
  const pause = (ms) => page.waitForTimeout(ms);
  const shot = async (label) => {
    await page.mouse.move(1, 1);
    await pause(500);
    await page.screenshot({
      path: dir + "/web-" + label + (mobile ? "-mobile" : "") + ".png",
      caret: "hide",
    });
  };
  const act = async (label) => {
    const target = button(label);
    await target.hover();
    await pause(360);
    await target.click();
  };
  let start, end;
  try {
    await page.goto("http://127.0.0.1:6174/");
    await page.getByRole("button", { name: "Офлайн-режим", exact: true }).click();
    await page.getByRole("button", { name: /^Скачать ·/ }).click();
    await expect(button("Доступно офлайн")).toBeVisible();
    await context.setOffline(true);
    await page.reload();
    await expect(button("Доступно офлайн")).toBeVisible();
    await page.evaluate(async () => {
      await document.fonts.ready;
      // The pointer is absent in headless recordings. Mark real pointer events.
      document.addEventListener(
        "pointerdown",
        (e) => {
          const dot = document.createElement("span");
          dot.style.cssText =
            "position:fixed;pointer-events:none;z-index:9999;width:26px;height:26px;border-radius:100%;border:2px solid #469255;background:#b6ed9166;left:" +
            (e.clientX - 13) +
            "px;top:" +
            (e.clientY - 13) +
            "px";
          (document.querySelector("dialog[open]") ?? document.body).append(dot);
          dot.animate([{ transform: "scale(.6)" }, { transform: "scale(2)", opacity: 0 }], 380).onfinish =
            () => dot.remove();
        },
        true,
      );
    });
    await pause(900);
    start = Date.now();
    await shot(mobile ? "start-dark" : "start-light");
    if (!mobile) await pause(1200);
    await act("Открыть пример");
    await act("Цитата 1");
    const mark = page.locator(".ocr-layer mark").filter({ hasText: "214" });
    await expect(mark).toBeInViewport();
    await shot(mobile ? "scan-dark" : "scan-light");
    if (!mobile) await pause(2100);
    await act("Вернуться к ответу");
    await expect(page.locator(".answer")).toContainText("214");
    await shot(mobile ? "answer-dark" : "answer-light");
    if (mobile) {
      await pause(550);
      start = Date.now();
      await pause(1550);
      await act("Другие примеры");
      await expect(page.getByRole("dialog")).toBeVisible();
      await shot("examples-dark");
      await pause(1450);
      await act(/Сумма в квитанции/);
      await expect(page.locator(".answer")).toContainText("3 480 ₽");
      await pause(1600);
      await act("Цитата 1");
      await expect(page.locator("article mark").filter({ hasText: "480" })).toBeInViewport();
      await shot("receipt-dark");
      await pause(2350);
      await act("Вернуться к ответу");
      await expect(page.locator(".answer")).toContainText("3 480 ₽");
      await pause(1500);
    } else {
      await pause(1350);
      await act("Цитата 1");
      await expect(mark).toBeInViewport();
      await pause(900);
      await act("Увеличить");
      await act("Увеличить");
      await expect(mark).toBeInViewport();
      await page.mouse.move(1, 1);
      await pause(1920);
    }
    end = Date.now();
    // Leave room for the capture encoder to flush before the theme changes.
    await pause(1350);
    if (!mobile) await act("Вернуться к ответу");
    await act("Сменить тему");
    await act("Цитата 1");
    await expect(mobile ? page.locator("article mark").filter({ hasText: "480" }) : mark).toBeInViewport();
    await shot(mobile ? "receipt-light" : "scan-dark");
    if (!mobile) {
      await act("Вернуться к ответу");
      await act("Сменить тему");
      await act("Другие примеры");
      await act(/Три документа/);
      await expect(page.locator(".quote")).toHaveCount(3);
      await act("Цитата 2");
      await expect(page.locator("article mark").filter({ hasText: "октября" })).toBeInViewport();
      await shot("overview-light");
    }
  } finally {
    await context.close();
  }
  const elapsed = Date.now() - start;
  const file = await video.path();
  const duration = Number(
    execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]),
  );
  const offset = Math.max(0, duration - elapsed / 1000 - 0.45);
  console.log({ name, offset, seconds: (end - start) / 1000 });
  return ["-ss", String(offset), "-t", String((end - start) / 1000), "-i", file];
}

async function artwork() {
  const page = await browser.newPage({ viewport: desktop });
  await page.goto(local("README.md"));
  const fonts = ["latin", "cyrillic"]
    .map(
      (subset) =>
        '@font-face{font-family:Manrope;font-weight:200 800;src:url("' +
        local("node_modules/@fontsource-variable/manrope/files/manrope-" + subset + "-wght-normal.woff2") +
        '")}',
    )
    .join("");
  const draw = async (file, body) => {
    await page.setContent(`<!doctype html><html lang="ru"><meta charset="utf-8"><style>${fonts}
      *{box-sizing:border-box} body{margin:0;overflow:hidden;background:radial-gradient(ellipse at 87% 14%,#24563c,transparent 65%),#0c281e;color:#f7fff6;font:550 26px Manrope;letter-spacing:-.025em;word-spacing:.06em}
      header{display:flex;align-items:center;gap:16px;font-weight:760;font-size:34px}
      header img{width:53px}header b{font-weight:550;color:#bbf392}
      h1{font-size:82px;letter-spacing:-.042em;font-weight:760;line-height:1.07;margin:0}em{color:#bcf393;font-style:normal}
      p{font-size:28px;line-height:1.45;color:#d4e4d9;margin-top:35px}
      footer{font-size:20px;letter-spacing:.03em;color:#aed2bc}
      .grid{position:absolute;inset:0 0 0 48%;background:radial-gradient(#9dd4ae55 1.1px,transparent 1.5px) 0 0/19px 19px;mask-image:linear-gradient(90deg,transparent,#000)}
      section{position:absolute;inset:65px 72px;display:flex;flex-direction:column;justify-content:space-between}
      .phone{position:absolute;background:#151716;box-shadow:0 0 0 2px #98b3a5,0 26px 52px #0019}
    </style>
    <div class="grid"></div><section><header><img src="${local("src/app/icon.svg")}">Контекст <b>Web</b></header>${body}</html>`);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((img) => img.decode()));
    });
    await page.screenshot({ path: dir + "/" + file + ".png" });
  };
  await draw(
    "backdrop",
    `<style>section{inset:90px 108px}.phone{top:20px;left:894px;width:406px;height:860px;border-radius:13px}</style>
    <div><h1>Проверка суммы<br><em>в квитанции</em></h1>
    <p>Откройте цитату и сверьте итог<br>с выделенной строкой в PDF.</p></div>
    <footer>390 × 844 &nbsp; / &nbsp; Тёмная тема &nbsp; / &nbsp; Без сети</footer></section><div class="phone"></div>`,
  );
  await page.setViewportSize({ width: 1280, height: 640 });
  await draw(
    "web-preview",
    `<style>
    h1{font-size:73px}p{font-size:25px;margin:26px 0 0}
    .phone{height:740px;width:342px;object-fit:cover;top:64px;left:862px;border:7px solid #151716;border-radius:26px;transform:rotate(5deg)}
    .chat{left:617px;top:144px;transform:rotate(-5deg);border-color:#1c261f}
    </style><div><h1>Поиск по PDF<br><em>без сети</em></h1>
    <p>От вопроса до выделенной<br>строки на скане</p></div>
    <footer>TypeScript &nbsp; / &nbsp; React &nbsp; / &nbsp; OCR</footer></section>
    <img class="phone chat" src="${local(dir + "/web-start-dark-mobile.png")}">
    <img class="phone" src="${local(dir + "/web-scan-dark-mobile.png")}">`,
  );
}

try {
  const [wide, narrow] = await Promise.all([record(false), record(true)]);
  await artwork();
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-y",
    ...wide,
    ...narrow,
    "-loop",
    "1",
    "-i",
    dir + "/backdrop.png",
    "-filter_complex",
    "[0:v]fps=25,setsar=1,setpts=PTS-STARTPTS[a];[1:v]fps=25,setpts=PTS-STARTPTS[m];[2:v][m]overlay=902:28:shortest=1,setsar=1[b];[a][b]concat=n=2:v=1:a=0[v]",
    "-map",
    "[v]",
    "-an",
    "-c:v",
    "libx264",
    "-crf",
    "16",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    dir + "/web.mp4",
  ]);
} finally {
  await browser.close();
}
