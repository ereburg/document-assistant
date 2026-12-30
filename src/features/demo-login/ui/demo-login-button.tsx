"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { attemptAuth, nextPath } from "@/entities/session";
import { rememberLibrarySpace } from "@/entities/document";
import { EntryActions, type Intent } from "./entry-actions";
import { useHydrated } from "@/shared/lib/use-hydrated";

export function DemoLoginButton({ primary = false }: { primary?: boolean } = {}) {
  const ready = useHydrated();
  const router = useRouter();
  const destination = nextPath(useSearchParams().get("next"));
  const direct = primary && ["/", "/chat"].includes(destination);
  const [pending, setPending] = useState<Intent>();
  const locked = useRef(false);

  async function login(intent: Intent) {
    if (locked.current) return;
    locked.current = true;
    setPending(intent);
    let navigating = false;
    try {
      if (
        !(await attemptAuth(
          "Демо-вход недоступен",
          "Попробуйте ещё раз чуть позже.",
          async (signal) => (await fetch("/api/auth/demo", { method: "POST", signal })).status,
        ))
      )
        return;
      sessionStorage.removeItem("da-active-conversation");
      rememberLibrarySpace("examples");
      if (intent === "example") sessionStorage.setItem("da-first-example", "1");
      else sessionStorage.removeItem("da-first-example");
      router.replace(intent === "tour" ? "/chat?tour=1" : destination);
      router.refresh();
      navigating = true;
    } finally {
      if (!navigating) {
        locked.current = false;
        setPending(undefined);
      }
    }
  }

  return <EntryActions primary={primary} direct={direct} ready={ready} pending={pending} login={login} />;
}
