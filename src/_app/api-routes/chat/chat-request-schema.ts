import { z } from "zod";

export const chatRequestSchema = z.object({
  id: z.string().min(1).max(200),
  messages: z
    .array(z.object({ role: z.string(), id: z.string().optional(), parts: z.array(z.unknown()) }))
    .min(1),
  profileId: z.string().max(80).optional(),
  provider: z.string().max(80).optional(),
  documentId: z.string().uuid().nullable().optional(),
});
