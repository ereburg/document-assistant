"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/shared/api/auth-client";
import { routes } from "@/shared/config/routes";
import { DropdownMenuItem } from "@/shared/ui/dropdown-menu";

export function SignOutMenuItem() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    await authClient.signOut();
    router.push(routes.login);
    router.refresh();
  }

  return (
    <DropdownMenuItem disabled={pending} onSelect={() => void signOut()}>
      {pending ? "Выходим…" : "Выйти"}
    </DropdownMenuItem>
  );
}
