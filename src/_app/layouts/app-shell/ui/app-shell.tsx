"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useCallback, useEffect } from "react";
import { installKeyboardNav } from "@/shared/lib/keyboard-nav";
import { AppSidebar } from "@/widgets/app-sidebar";
import { routes } from "@/shared/config/routes";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/shared/ui/sidebar";

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  useEffect(() => installKeyboardNav(), []);
  const onNewChat = useCallback(() => {
    window.dispatchEvent(new Event("da-new-chat"));
    router.push(routes.chat);
  }, [router]);

  return (
    <SidebarProvider className="h-dvh overflow-hidden">
      <AppSidebar onNewChat={onNewChat} />
      <SidebarInset className="h-dvh min-h-0 min-w-0 overflow-hidden">
        <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-3 md:hidden">
          <SidebarTrigger aria-label="Открыть меню" />
          <p className="truncate text-sm font-medium">Ассистент</p>
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
