import { test, expect } from "bun:test";
import { chatError, saveFailure } from "./stream-error";
test("persistence failure is identified by the stream code independently of copy", () => {
  expect(chatError(saveFailure("Другая формулировка"))).toEqual({
    code: "chat_save_failed",
    message: "Другая формулировка",
  });
  expect(chatError("Не удалось сохранить диалог").code).toBeUndefined();
  expect(chatError('{"error":{"code":"offline","message":"Ошибка сети"}}').message).toBe("Ошибка сети");
  expect(chatError('{"error":null}').code).toBeUndefined();
});
