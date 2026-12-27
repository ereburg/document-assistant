import { z } from "zod";
const breakdown = z.array(z.object({ key: z.string(), costRub: z.number(), requests: z.number() }));
export const usageResponse = z.object({
  todayBreakdown: z.object({ byProvider: breakdown, byKind: breakdown }),
  today: z.number(),
  platformToday: z.number().optional(),
  total: z.number(),
  limit: z.number(),
  byProvider: breakdown,
  byKind: breakdown,
});
