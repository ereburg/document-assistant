"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { attemptAuth, nextPath } from "@/entities/session";
import { ArrowRight } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { useHydrated } from "@/shared/lib/use-hydrated";

export function DemoLoginButton({ primary = false }: { primary?: boolean } = {}) {
  const ready = useHydrated();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, setPending] = useState(false);

  async function login() {
    setPending(true);
    try {
      if (
        await attemptAuth(
          "Демо-вход недоступен",
          "Попробуйте ещё раз чуть позже.",
          async (signal) => (await fetch("/api/auth/demo", { method: "POST", signal })).status,
        )
      ) {
        sessionStorage.setItem("demo-intro", "1");
        router.replace(nextPath(searchParams.get("next")));
        router.refresh();
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Button
      type="button"
      className={primary ? "entry-go" : "outline w-full"}
      variant={primary ? "default" : "outline"}
      disabled={!ready || pending}
      aria-busy={!ready || pending}
      onClick={() => void login()}
    >
      {pending ? (
        "Открываем демо…"
      ) : primary ? (
        <>
          Попробовать демо <ArrowRight className="size-5" />
        </>
      ) : (
        "Войти в демо"
      )}
    </Button>
  );
}
