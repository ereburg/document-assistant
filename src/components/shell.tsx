"use client";

import { FileText, MessageSquareText, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";

const links = [
  { href: "/documents", label: "Документы", icon: FileText },
  { href: "/chat", label: "Чат", icon: MessageSquareText },
  { href: "/expenses", label: "Расходы", icon: Wallet },
];

function NavLinks({ fill }: { fill?: boolean }) {
  const pathname = usePathname();
  return (
    <>
      {links.map((link) => {
        const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
        const Icon = link.icon;
        return (
          <Button key={link.href} asChild variant={active ? "default" : "ghost"} size="sm" className={fill ? "w-full justify-start" : "shrink-0 justify-start"}>
            <Link href={link.href}>
              <Icon data-icon="inline-start" />
              {link.label}
            </Link>
          </Button>
        );
      })}
    </>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const chat = pathname === "/chat";

  return (
    <div className="flex h-dvh flex-col overflow-hidden md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="hidden h-dvh min-h-0 flex-col border-r border-border bg-card/80 md:flex">
        <div className="flex flex-col gap-2 px-4 pt-6">
          <p className="font-serif text-2xl leading-none">Ассистент</p>
          <p className="text-sm text-muted-foreground">Ответы по вашим документам, со ссылкой на фрагмент.</p>
        </div>
        <nav className="flex flex-col gap-1 px-3 py-6">
          <NavLinks fill />
        </nav>
        <div className="mt-auto flex items-center justify-between gap-3 border-t border-border px-4 py-3">
          <p className="min-w-0 truncate text-xs text-muted-foreground">Пет-проект</p>
          <ThemeToggle />
        </div>
      </aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3 md:hidden">
          <p className="font-serif text-xl">Ассистент</p>
          <ThemeToggle />
        </header>
        <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-border px-3 py-2 md:hidden">
          <NavLinks />
        </nav>
        <main className={chat ? "flex min-h-0 flex-1 flex-col overflow-hidden" : "min-h-0 flex-1 overflow-y-auto"}>
          {chat ? children : <div className="mx-auto w-full max-w-4xl px-4 py-6 md:px-6 md:py-8">{children}</div>}
        </main>
      </div>
    </div>
  );
}
