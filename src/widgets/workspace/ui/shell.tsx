"use client";

import { Workspace } from "@/widgets/workspace/ui/workspace";
import { WorkspaceDrafts } from "./conversation";
import { useWorkspaceEnd } from "@/features/session-exit";
import { useWorkspaceOwner } from "@/entities/session";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
export function Shell({ children }: { children: ReactNode }) {
  const owner = useWorkspaceOwner();
  const ended = useWorkspaceEnd();
  if (ended) return <p role="status">Сессия завершена</p>;
  return (
    <WorkspaceDrafts key={owner}>
      <Frame>{children}</Frame>
    </WorkspaceDrafts>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const chat = pathname.startsWith("/chat");
  const shell = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const viewport = window.visualViewport;
    const root = shell.current;
    if (!chat || !viewport || !root) return;
    function resize() {
      if (!root || !viewport) return;
      const keyboard = viewport.scale === 1 && viewport.height < window.innerHeight - 100;
      root.style.height = keyboard ? viewport.height + "px" : "";
      root.style.transform = keyboard ? "translateY(" + viewport.offsetTop + "px)" : "";
      root.toggleAttribute("data-keyboard", keyboard);
    }
    resize();
    viewport.addEventListener("resize", resize);
    viewport.addEventListener("scroll", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
      viewport.removeEventListener("scroll", resize);
      root.style.height = root.style.transform = "";
      root.removeAttribute("data-keyboard");
    };
  }, [chat]);

  if (pathname === "/profile") return children;
  return (
    <div ref={shell} className="group/shell flex h-dvh overflow-hidden">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-card focus:p-3"
      >
        К содержимому
      </a>
      {chat ? children : <Workspace>{children}</Workspace>}
    </div>
  );
}
