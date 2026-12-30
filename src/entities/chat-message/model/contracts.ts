import { z } from "zod";
export const chatId = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[\w-]+$/);
export const turnSchema = z.object({
  id: chatId,
  provider: z.string().max(80).optional(),
  previousId: chatId.nullable(),
  turn: z.discriminatedUnion("type", [
    z.object({
      type: z.literal("question"),
      space: z.enum(["personal", "examples"]).optional(),
      documentIds: z.array(z.string().uuid()).min(1).max(100).optional(),
      id: chatId,
      text: z.string().trim().min(1).max(8000),
    }),
    z.object({ type: z.literal("approval"), id: z.string().min(1), approved: z.boolean() }),
  ]),
});
export type TurnRequest = z.infer<typeof turnSchema>;
