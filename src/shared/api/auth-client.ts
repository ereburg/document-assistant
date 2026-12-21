"use client";

import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  plugins: [
    inferAdditionalFields({
      user: {
        role: { type: "string", required: false },
        isDemo: { type: "boolean", required: false },
      },
    }),
  ],
});

export function sessionIsDemo(user: { isDemo?: boolean | null } | null | undefined) {
  return Boolean(user?.isDemo);
}
