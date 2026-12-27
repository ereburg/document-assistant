import { z } from "zod";
export const providersResponse = z.object({
  quota: z
    .object({
      limit: z.number().int().nonnegative(),
      used: z.number().int().nonnegative(),
      pending: z.number().int().nonnegative(),
      remaining: z.number().int().nonnegative(),
      resetsAt: z.iso.datetime(),
      platform: z.enum(["available", "unconfigured", "minute_limit", "daily_limit"]),
    })
    .optional(),
  providers: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      configured: z.boolean(),
      supportsTools: z.boolean(),
      supportsUsage: z.boolean(),
    }),
  ),
});
