import { z } from "zod";
import { ocrLayer } from "@context/core/ocr";
export { ocrLayer, type OcrLayer } from "@context/core/ocr";

// A canonical transcript is optional for older pages stored as word boxes only.
export const ocrPage = ocrLayer.extend({ text: z.string().optional() });
