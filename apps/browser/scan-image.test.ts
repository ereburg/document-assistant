import { expect, test } from "bun:test";
import { encodeScan } from "./scan-image";

function canvasWith(encode: HTMLCanvasElement["toBlob"]) {
  return { width: 1720, height: 3600, toBlob: encode } as HTMLCanvasElement;
}

test("буфер освобождается до завершения кодирования, размеры слоя сохраняются", async () => {
  let complete!: BlobCallback;
  let mime: string | undefined;
  const canvas = canvasWith((callback, type) => {
    complete = callback;
    mime = type;
  });
  const result = encodeScan(canvas);
  expect(mime).toBe("image/png");
  expect([canvas.width, canvas.height]).toEqual([0, 0]);
  const blob = new Blob(["scan"], { type: mime });
  complete(blob);
  expect(await result).toEqual({ blob, width: 1720, height: 3600 });
});

test("ошибка кодирования не удерживает буфер и не передаёт пустой результат в OCR", async () => {
  for (const canvas of [
    canvasWith((callback) => callback(null)),
    canvasWith(() => {
      throw new Error("encoding failed");
    }),
  ]) {
    await expect(encodeScan(canvas)).rejects.toThrow();
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
  }
});
