import { test, expect } from "bun:test";
import { estimate, percentOf } from "./welcome";

test("оценка появляется после замера скорости и исчезает при остановке передачи", () => {
  expect(estimate(1200, 0)).toBe("Оцениваем время…");
  expect(estimate(200, 0.1)).toBe("Оцениваем время…");
  expect(estimate(5000, 0.25)).toBe("Ещё около 15 с");
  expect(estimate(40000, 0.25)).toBe("Ещё около 2 мин");
  expect(estimate(5000, 0.9)).toBe("Ещё несколько секунд");
  expect(estimate(11000, 0.5, 5500)).toBe("Ждём данные…");
  expect(estimate(6000, 1)).toBe("Завершаем…");
  expect(percentOf({ loaded: 999, total: 1000, started: 0, updated: 1 })).toBe(99);
});
