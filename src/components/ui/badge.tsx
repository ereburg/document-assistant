import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const tones = {
  ready: "bg-accent/15 text-accent",
  failed: "bg-danger/15 text-danger",
  progress: "bg-muted text-foreground",
};

export function Badge({ children, tone }: { children: ReactNode; tone: keyof typeof tones }) {
  return <span className={cn("inline-flex rounded-full px-2.5 py-1 text-xs font-medium", tones[tone])}>{children}</span>;
}
