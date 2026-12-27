import { z } from "zod";
export const providersResponse = z.object({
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
