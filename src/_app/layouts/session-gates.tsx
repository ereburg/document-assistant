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
  return (
    <DemoProvider demo={user.isDemo} personalKeys={demoPolicy().personalKeys}>
      {children}
    </DemoProvider>
  );
}

export async function authPageAccess() {
  await connection();
  return enabledAuthProviders();
}
