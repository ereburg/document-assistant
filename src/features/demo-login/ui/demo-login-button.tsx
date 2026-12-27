"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { routes } from "@/shared/config/routes";
import { Button } from "@/shared/ui/button";
import { toast } from "@/shared/ui/toast";

export function DemoLoginButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function login() {
    setPending(true);
    const response = await fetch("/api/auth/demo", { method: "POST" });
    setPending(false);
    if (!response.ok) {
      toast.add({
        type: "error",
        title: "Демо-вход недоступен",
        description: "Попробуйте ещё раз чуть позже.",
      });
      return;
    }
    router.push(routes.chat);
    router.refresh();
  }

  return (
    <Button
      type="button"
      className="outline w-full"
      variant="outline"
      disabled={pending}
      onClick={() => void login()}
    >
      {pending ? "Открываем демо…" : "Войти в демо"}
    </Button>
  );
}
