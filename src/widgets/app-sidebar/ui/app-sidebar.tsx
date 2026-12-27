"use client";

import { FileText, Receipt, Upload } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { ChatSummaryDto } from "@/entities/chat/model/types";
import { useChatsQuery } from "@/entities/chat";
import { documentKind, isProcessingStatus, useDocumentsQuery } from "@/entities/document";
import { formatRub, usageKeys, useUsageQuery } from "@/entities/usage";
import { NewChatButton } from "@/features/new-chat";
import { ThemeToggle } from "@/features/toggle-theme";
import { UserMenu } from "./user-menu";
import { finishUploadAfterDocuments, UploadBusy, useUploadDocument } from "@/features/upload-document";
import { Spinner } from "@/shared/ui/spinner";
import { routes } from "@/shared/config/routes";
import { cn } from "@/shared/lib/cn";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from "@/shared/ui/sidebar";

function moscowKey(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function groupChats(chats: ChatSummaryDto[]) {
  const today = moscowKey(new Date());
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = moscowKey(yesterdayDate);
  const groups = [
    { label: "Сегодня", items: [] as ChatSummaryDto[] },
    { label: "Вчера", items: [] as ChatSummaryDto[] },
    { label: "Ранее", items: [] as ChatSummaryDto[] },
  ];
  for (const chat of chats) {
    const key = moscowKey(new Date(chat.createdAt));
    if (key === today) groups[0]?.items.push(chat);
    else if (key === yesterday) groups[1]?.items.push(chat);
    else groups[2]?.items.push(chat);
  }
  return groups.filter((group) => group.items.length > 0);
}

export function AppSidebar({ onNewChat }: { onNewChat: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const { setOpenMobile } = useSidebar();
  const chatsQuery = useChatsQuery();
  const documentsQuery = useDocumentsQuery();
  const usageQuery = useUsageQuery(1);
  const upload = useUploadDocument();
  const uploading = upload.busy;
  const chats = chatsQuery.data ?? [];
  const documents = documentsQuery.data ?? [];
  const usage = usageQuery.data ?? null;
  const [uploadError, setUploadError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const processing = documents.some((document) => isProcessingStatus(document.status));
  const wasProcessing = useRef(false);

  useEffect(() => {
    if (wasProcessing.current && !processing) {
      void queryClient.invalidateQueries({ queryKey: usageKeys.all });
    }
    wasProcessing.current = processing;
  }, [processing, queryClient]);

  useEffect(() => {
    if (pathname.startsWith(routes.documents)) finishUploadAfterDocuments();
  }, [pathname]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onNewChat();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onNewChat]);

  const ready = documents.filter((document) => document.status === "ready");
  const groups = groupChats(chats);
  const chatActive = pathname === routes.chat || pathname.startsWith(`${routes.chat}/`);

  return (
    <Sidebar collapsible="offcanvas" className="border-sidebar-border">
      <SidebarHeader className="h-14 justify-center px-3">
        <Link
          href={routes.chat}
          className="flex items-center gap-2 rounded-md px-1 focus-visible:outline-none"
          aria-label="Ассистент по документам"
        >
          <span className="flex size-7 items-center justify-center rounded-lg bg-brand-soft text-brand-soft-foreground">
            <FileText className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">Ассистент</span>
            <span className="block truncate text-xs text-muted-foreground">по документам</span>
          </span>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent className="px-2">
            <NewChatButton
              onClick={() => {
                setOpenMobile(false);
                onNewChat();
              }}
            />
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={pathname.startsWith(routes.documents)}
                  tooltip="Документы"
                >
                  <Link
                    href={routes.documents}
                    aria-current={pathname.startsWith(routes.documents) ? "page" : undefined}
                  >
                    <FileText />
                    <span>Документы</span>
                    <span className="ml-auto font-mono text-xs text-muted-foreground">
                      {documents.length}
                    </span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={pathname.startsWith(routes.expenses)} tooltip="Расходы">
                  <Link
                    href={routes.expenses}
                    aria-current={pathname.startsWith(routes.expenses) ? "page" : undefined}
                  >
                    <Receipt />
                    <span>Расходы</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        {groups.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((chat) => {
                  const href = routes.chatSession(chat.externalId);
                  const active = pathname === href;
                  return (
                    <SidebarMenuItem key={chat.id}>
                      <SidebarMenuButton asChild isActive={active} className="h-8">
                        <Link href={href} aria-current={active ? "page" : undefined} className="truncate">
                          <span className="truncate">{chat.title}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
        <SidebarGroup>
          <SidebarGroupLabel>Документы</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {ready.slice(0, 5).map((document) => (
                <SidebarMenuItem key={document.id}>
                  <SidebarMenuButton asChild className="h-8">
                    <Link href={routes.document(document.id)}>
                      <span className="w-8 shrink-0 font-mono text-[10px] text-muted-foreground">
                        {documentKind(document.title, document.mime)}
                      </span>
                      <span className="truncate">{document.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
              <SidebarMenuItem>
                {uploading ? (
                  <SidebarMenuButton
                    type="button"
                    className="h-8 text-muted-foreground"
                    aria-disabled="true"
                    disabled
                  >
                    <Spinner aria-hidden />
                    <span>Загрузка файла…</span>
                  </SidebarMenuButton>
                ) : (
                  <SidebarMenuButton asChild className="h-8 text-muted-foreground">
                    <label>
                      <Upload />
                      <span>Загрузить файл</span>
                      <input
                        className="sr-only"
                        type="file"
                        accept=".pdf,.docx,.md,.markdown,application/pdf"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (!file || upload.busy) return;
                          setUploadError(null);
                          void upload
                            .uploadFile(file, { awaitDocuments: true })
                            .then((result) => {
                              if (!result) return;
                              if (pathname.startsWith(routes.documents)) finishUploadAfterDocuments();
                              router.push(routes.documents);
                            })
                            .catch((error: unknown) =>
                              setUploadError(
                                error instanceof Error ? error.message : "Не удалось загрузить файл",
                              ),
                            );
                        }}
                      />
                    </label>
                  </SidebarMenuButton>
                )}
              </SidebarMenuItem>
            </SidebarMenu>
            {uploading ? <UploadBusy className="px-3 pt-1" /> : null}
            {uploadError ? <p className="px-3 pt-1 text-xs text-destructive">{uploadError}</p> : null}
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarSeparator />
      <SidebarFooter className="gap-2">
        <UserMenu />
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium">Расходы сегодня</p>
            <p className={cn("truncate font-mono text-[11px] text-muted-foreground", chatActive && "")}>
              {usage ? `${formatRub(usage.today)} из ${formatRub(usage.limit)} сегодня` : "Считаю расходы…"}
            </p>
          </div>
          <ThemeToggle />
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
