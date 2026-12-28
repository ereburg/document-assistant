import { expect, test } from "bun:test";
import { recognizedPage } from "@context/core/recognized-page";
import type { Block } from "tesseract.js";
import { hasGrid, clearGrid, tableScale } from "./table-scan";

function bitmap() {
  const width = 240,
    height = 320;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  function paint(x: number, y: number, w: number, h: number) {
    for (let i = y; i < y + h; i++) data.fill(0, 4 * (i * width + x), 4 * (i * width + x + w));
  }
  return {
    image: { data, width, height } as ImageData,
    paint,
    pixel: (x: number, y: number) => data[4 * (y * width + x)],
  };
}

test("сетка удаляется вместе с пересечениями, точки и штрихи внутри ячейки остаются", () => {
  const { image, paint, pixel } = bitmap();
  for (let y = 10; y <= 260; y += 50) paint(10, y, 220, 2);
  for (let x = 10; x <= 210; x += 100) paint(x, 10, 2, 252);
  paint(0, 270, 240, 40);
  paint(25, 20, 2, 19);
  paint(35, 37, 2, 2);
  expect(hasGrid(image)).toBe(true);
  expect(pixel(10, 10)).toBe(0);
  expect(clearGrid(image)).toBe(true);
  expect(pixel(10, 10)).toBe(255);
  expect(pixel(120, 60)).toBe(255);
  expect(pixel(20, 280)).toBe(0);
  expect(pixel(25, 25)).toBe(0);
  expect(pixel(35, 38)).toBe(0);
});

test("полосы и рамки без сетки остаются неизменными", () => {
  const { image, paint } = bitmap();
  paint(0, 0, 240, 45);
  for (let y = 60; y < 310; y += 45) paint(0, y, 240, 2);
  const before = image.data.slice();
  expect(hasGrid(image)).toBe(false);
  expect(clearGrid(image)).toBe(false);
  expect(image.data).toEqual(before);
});

test("масштаб для таблиц ограничен площадью, длинной стороной и увеличением", () => {
  expect(tableScale(450, 1000)).toBe(3.6);
  expect(tableScale(1000, 450)).toBe(3.6);
  expect(tableScale(1000, 1000) ** 2).toBeCloseTo(6.4);
  expect(tableScale(50, 100)).toBe(6);
});

test("разбиение таблицы на строки сохраняет координаты и не меняет обычные абзацы", () => {
  const lines = [
    ["Свет", "25,00"],
    ["Вода", "13,80"],
  ].map((row, i) => ({
    words: row.map((text, j) => ({
      text,
      bbox: { x0: 100 * j, y0: 20 * i, x1: 100 * j + 55, y1: 20 * i + 15 },
    })),
  }));
  const blocks = [{ paragraphs: [{ lines }] }] as Block[];
  const paragraph = recognizedPage(blocks, 200, 80);
  const table = recognizedPage(blocks, 200, 80, true);
  expect(paragraph.text).toBe("Свет 25,00 Вода 13,80");
  expect(table.text).toBe("Свет 25,00\n\nВода 13,80");
  expect(table.layer).toEqual(paragraph.layer);
});

test("битовая маска не затрагивает соседние пиксели и обрабатывает последний неполный байт", () => {
  const width = 203,
    height = 201;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const expected = data.slice();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x);
      if (y % 50 === 0 || x % 101 === 0) data.fill(0, i, i + 4);
      else if ((x + y) % 11 === 0) {
        data[i] = expected[i] = 50;
        data[i + 1] = expected[i + 1] = 80;
      }
    }
  }
  expect(clearGrid({ width, height, data } as ImageData)).toBe(true);
  expect(data).toEqual(expected);
});
