"use client";
import { useState } from "react";
import { Clock3, Info } from "lucide-react";
import { useAccountLogin } from "@/entities/session";
import { useSessionExit, DemoPanel } from "@/features/session-exit";
import { Action } from "@/shared/ui/button";

export function DemoInfo({ startTour }: { startTour?: () => void } = {}) {
  const [open, setOpen] = useState(false);
  const accountLogin = useAccountLogin();
  const exit = useSessionExit();
  return (
    <>
      <Action
        type="button"
        aria-haspopup="dialog"
        className="demo-info suggestion min-w-11 justify-center"
        onClick={() => setOpen(true)}
      >
        <Clock3 className="max-[380px]:hidden" size={15} />
        <span>
          Демо<span className="max-[380px]:sr-only"> · 24 ч</span>
        </span>
        <Info className="hidden sm:block" size={15} />
      </Action>
      {open && (
        <DemoPanel
          accountLogin={accountLogin}
          startTour={startTour}
          close={() => setOpen(false)}
          request={exit.prompt}
        />
      )}
      {exit.confirmation}
    </>
  );
}
