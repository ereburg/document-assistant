"use client";

import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();

export function sessionIsDemo(user: { isDemo?: boolean } | null | undefined) {
  return Boolean(user?.isDemo);
}
