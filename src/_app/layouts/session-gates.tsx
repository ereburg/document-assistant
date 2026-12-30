import { connection } from "next/server";
import { enabledAuthProviders } from "@/server/auth/providers";
import { demoPolicy } from "@/server/config/demo-mode";
import { DemoProvider } from "@/entities/session";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getSessionUser } from "@/server/auth/require-session";

export async function RedirectIfAuthenticated({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  if (user) redirect("/chat");
  return children;
}

export async function RequireAuthenticated({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const policy = demoPolicy();
  return (
    <DemoProvider
      owner={user.id}
      demo={user.isDemo}
      personalKeys={policy.personalKeys}
      accountLogin={policy.email || policy.oauth}
    >
      {children}
    </DemoProvider>
  );
}

export async function authPageAccess() {
  await connection();
  return enabledAuthProviders();
}
