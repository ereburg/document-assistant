"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  attemptAuth,
  authPath,
  nextPath,
  useAuthProvidersQuery,
  type OAuthProvider,
} from "@/entities/session";
import { authClient } from "@/shared/api/auth-client";

import { Button } from "@/shared/ui/button";

export function OAuthButtons() {
  const next = useSearchParams().get("next");
  const providers = useAuthProvidersQuery();
  const [pending, setPending] = useState<OAuthProvider | null>(null);
  const github = providers.data?.github ?? false;
  const google = providers.data?.google ?? false;
  if (!github && !google) return null;

  async function start(provider: OAuthProvider) {
    setPending(provider);
    try {
      await attemptAuth("Не удалось начать вход", "Попробуйте другой способ входа.", async (signal) => {
        const { error } = await authClient.signIn.social({
          provider,
          callbackURL: nextPath(next),
          errorCallbackURL: new URL(authPath("/login", next), window.location.origin).href,
          fetchOptions: { signal },
        });
        return error?.status ?? 200;
      });
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="grid gap-2">
      {github ? (
        <Button
          type="button"
          variant="outline"
          disabled={pending !== null}
          busy={pending === "github"}
          onClick={() => void start("github")}
        >
          {pending === "github" ? "Переходим в GitHub…" : "Войти через GitHub"}
        </Button>
      ) : null}
      {google ? (
        <Button
          type="button"
          variant="outline"
          disabled={pending !== null}
          busy={pending === "google"}
          onClick={() => void start("google")}
        >
          {pending === "google" ? "Переходим в Google…" : "Войти через Google"}
        </Button>
      ) : null}
    </div>
  );
}
