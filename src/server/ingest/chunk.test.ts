import { describe, expect, it } from "bun:test";
import { chunkPages } from "./chunk";

describe("chunkPages", () => {
  it("keeps a short section as one chunk with its heading and page", () => {
    const chunks = chunkPages(
      [
        {
          page: 2,
          text: "# Правила записи\n\nЗапись к врачу открыта ежедневно с 07:30 до 20:00.",
        },
      ],
      { size: 800, overlap: 150 },
    );
    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.heading).toBe("Правила записи");
    expect(chunks[0]?.page).toBe(2);
    expect(chunks[0]?.content).toContain("07:30 до 20:00");
  });

  it("starts a new chunk when the heading changes", () => {
    const chunks = chunkPages(
      [
        {
          page: null,
          text: "# Запись\n\nПервичный приём длится 30 минут.\n\n# Опоздания\n\nЕсли пациент опаздывает больше чем на 15 минут, приём переносят.",
        },
      ],
      { size: 800, overlap: 150 },
    );
    expect(chunks.map((chunk) => chunk.heading)).toEqual(["Запись", "Опоздания"]);
    expect(chunks[1]?.content).toContain("15 минут");
    expect(chunks[1]?.content).not.toContain("30 минут");
  });

  it("splits a long paragraph and overlaps the tail", () => {
    const words = Array.from({ length: 200 }, (_, index) => `слово${index}`);
    const chunks = chunkPages([{ page: 1, text: words.join(" ") }], { size: 400, overlap: 80 });
    expect(chunks.length).toBeGreaterThan(1);
    const first = chunks[0]?.content ?? "";
    const second = chunks[1]?.content ?? "";
    expect(first.length).toBeLessThanOrEqual(400);
    const tail = first.slice(-40);
    expect(second.startsWith(tail) || second.includes(tail.trim().split(" ").slice(-2).join(" "))).toBe(true);
    expect(chunks.every((chunk) => chunk.page === 1)).toBe(true);
  });

  it("does not merge text from different pages", () => {
    const chunks = chunkPages(
      [
        { page: 1, text: "Первая страница клиники говорит о записи." },
        { page: 2, text: "Вторая страница клиники говорит о тарифах." },
      ],
      { size: 800, overlap: 150 },
    );
    expect(chunks).toHaveLength(2);
    expect(chunks[0]?.page).toBe(1);
    expect(chunks[1]?.page).toBe(2);
    expect(chunks[0]?.content).not.toContain("тарифах");
  });

  it("treats an uppercase line as a heading", () => {
    const chunks = chunkPages(
      [{ page: 1, text: "ПОДГОТОВКА К КРОВИ\n\nОбщий анализ крови сдают натощак." }],
      { size: 800, overlap: 150 },
    );
    expect(chunks[0]?.heading).toBe("ПОДГОТОВКА К КРОВИ");
    expect(chunks[0]?.content).toContain("натощак");
  });
});
