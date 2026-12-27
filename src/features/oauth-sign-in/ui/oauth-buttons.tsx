"use client";

import { useState } from "react";
import { useAuthProvidersQuery, type OAuthProvider } from "@/entities/session";
import { authClient } from "@/shared/api/auth-client";
import { routes } from "@/shared/config/routes";
import { Button } from "@/shared/ui/button";
import { toast } from "@/shared/ui/toast";

export function OAuthButtons() {
  const providers = useAuthProvidersQuery();
  const [pending, setPending] = useState<OAuthProvider | null>(null);
  const github = providers.data?.github ?? false;
  const google = providers.data?.google ?? false;
  if (!github && !google) return null;

  async function start(provider: OAuthProvider) {
    setPending(provider);
    const { error } = await authClient.signIn.social({
      provider,
      callbackURL: routes.chat,
      errorCallbackURL: new URL(routes.login, window.location.origin).href,
    });
    if (error) {
      setPending(null);
      toast.add({
        type: "error",
        title: "Не удалось начать вход",
        description: "Попробуйте другой способ входа.",
      });
    }
  }

  return (
    <div className="grid gap-2">
      {github ? (
        <Button
          type="button"
          variant="outline"
          disabled={pending !== null}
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
          onClick={() => void start("google")}
        >
          {pending === "google" ? "Переходим в Google…" : "Войти через Google"}
        </Button>
      ) : null}
    </div>
  );
}
