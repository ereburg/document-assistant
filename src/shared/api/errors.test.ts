import { describe, expect, it } from "bun:test";
import { humanizeMessage, uploadFailureMessage } from "./errors";

describe("uploadFailureMessage", () => {
  it("maps platform 413 bodies to the size limit", () => {
    expect(uploadFailureMessage(413, "Request Entity Too Large\nFUNCTION_PAYLOAD_TOO_LARGE")).toBe(
      "Файл больше 10 МБ. Выберите документ до 10 МБ.",
    );
  });

  it("keeps a Russian server message for unsupported files", () => {
    expect(
      uploadFailureMessage(
        415,
        JSON.stringify({
          error: { code: "unsupported_type", message: "Нужен PDF, DOCX или Markdown до 10 МБ" },
        }),
      ),
    ).toBe("Нужен PDF, DOCX или Markdown до 10 МБ");
  });

  it("does not blame format when the body is empty", () => {
    expect(uploadFailureMessage(500, "")).toBe("Сервис временно недоступен. Попробуйте ещё раз.");
  });
});

describe("humanizeMessage", () => {
  it("translates an English payload error", () => {
    expect(humanizeMessage("FUNCTION_PAYLOAD_TOO_LARGE")).toBe(
      "Файл больше 10 МБ. Выберите документ до 10 МБ.",
    );
  });
});
