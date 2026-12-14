"use client";

import { FileText, MessageSquareText, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

const links = [
  { href: "/documents", label: "Документы", icon: FileText },
  { href: "/chat", label: "Чат", icon: MessageSquareText },
  { href: "/expenses", label: "Расходы", icon: Wallet },
];

function NavLinks() {
  const pathname = usePathname();
  return (
    <>
      {links.map((link) => {
        const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
        const Icon = link.icon;
        return (
          <Link
            key={link.href}
            href={link.href}
            className={cn(
              "flex items-center gap-2 rounded-full px-3 py-2 text-sm transition-colors",
              active ? "bg-accent text-accent-foreground" : "text-foreground/80 hover:bg-muted",
            )}
          >
            <Icon className="h-4 w-4" />
            {link.label}
          </Link>
        );
      })}
    </>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen md:grid md:grid-cols-[240px_1fr]">
      <aside className="hidden border-r border-border bg-card/80 md:flex md:flex-col md:px-4 md:py-6">
        <div className="px-2">
          <p className="font-serif text-2xl leading-none">Ассистент</p>
          <p className="mt-2 text-sm text-muted-foreground">Ответы по вашим документам, со ссылкой на фрагмент.</p>
        </div>
        <nav className="mt-8 flex flex-col gap-1">
          <NavLinks />
        </nav>
        <div className="mt-auto flex items-center justify-between px-2 pt-6">
          <p className="text-xs text-muted-foreground">Пет-проект</p>
          <ThemeToggle />
        </div>
      </aside>
      <div className="flex min-h-screen flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 md:hidden">
          <p className="font-serif text-xl">Ассистент</p>
          <ThemeToggle />
        </header>
        <nav className="flex gap-1 overflow-x-auto border-b border-border px-3 py-2 md:hidden">
          <NavLinks />
        </nav>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 md:px-8">{children}</main>
      </div>
    </div>
  );
}
