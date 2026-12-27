import { z } from "zod";
// Boxes in the rasterized page's coordinate system (after intrinsic PDF rotation).
export const ocrLayer = z.object({
  width: z.number().positive(),
  height: z.number().positive(),
  words: z.array(z.tuple([z.string(), z.number(), z.number(), z.number(), z.number()])),
});
export type OcrLayer = z.infer<typeof ocrLayer>;
