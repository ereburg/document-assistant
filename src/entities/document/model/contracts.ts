import { z } from "zod";
export const documentLabels = {
  queued: "В очереди",
  parsing: "Чтение файла",
  embedding: "Индексация",
  ready: "Готов",
  failed: "Ошибка",
} as const;
const documentBase = z.object({
  id: z.string(),
  title: z.string(),
  status: z.enum(Object.keys(documentLabels) as (keyof typeof documentLabels)[]),
  error: z.string().nullable(),
  processedChunks: z.number().int().nonnegative().default(0),
  totalChunks: z.number().int().positive().nullable().default(null),
});
export type DocumentState = z.infer<typeof documentBase>;
export const documentList = z.object({
  maxBytes: z.number().positive().default(10485760),
  documents: z.array(
    documentBase.extend({
      demo: z.boolean(),
      createdAt: z.string(),
      sizeBytes: z.number(),
      pageCount: z.number().nullable(),
      mime: z.string(),
    }),
  ),
});
export const documentDetail = z.object({
  document: documentBase.extend({
    originalPdf: z.boolean().optional(),
    sizeBytes: z.number().optional(),
    mime: z.string().optional(),
    pageCount: z.number().nullable().optional(),
    demo: z.boolean().optional(),
    createdAt: z.string().optional(),
  }),
  ocrPages: z.array(z.number().int().positive()).optional(),
  chunks: z.array(
    z.object({
      id: z.string(),
      idx: z.number(),
      content: z.string(),
      heading: z.string().nullable().optional(),
      page: z.number().nullable(),
      tokenCount: z.number(),
    }),
  ),
});
