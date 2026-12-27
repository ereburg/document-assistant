"use client";

import { SignOutMenuItem } from "@/features/sign-out";
import { authClient, sessionIsDemo } from "@/shared/api/auth-client";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/ui/avatar";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";

function initialOf(name: string, email: string) {
  const source = name.trim() || email.trim();
  return source.slice(0, 1).toUpperCase() || "U";
}

export function UserMenu() {
  const { data, isPending } = authClient.useSession();
  const user = data?.user;
  if (isPending) {
    return <div className="h-9 rounded-md bg-muted/60" aria-hidden />;
  }
  if (!user) return null;

  const isDemo = sessionIsDemo(user);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            className="h-auto w-full justify-start gap-2 px-1 py-1.5"
            aria-label="Меню пользователя"
          >
            <Avatar size="sm">
              {user.image ? <AvatarImage src={user.image} alt="" /> : null}
              <AvatarFallback>{initialOf(user.name, user.email)}</AvatarFallback>
            </Avatar>
            <span className="min-w-0 flex-1 text-left">
              <span className="flex items-center gap-1">
                <span className="truncate text-xs font-medium">{user.name || "Пользователь"}</span>
                {isDemo ? <Badge variant="secondary">Демо</Badge> : null}
              </span>
              <span className="block truncate text-[11px] text-muted-foreground">{user.email}</span>
            </span>
          </Button>
        }
      />
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <span className="flex items-center gap-1">
            <span className="truncate text-sm font-medium">{user.name}</span>
            {isDemo ? <Badge variant="secondary">Демо</Badge> : null}
          </span>
          <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <SignOutMenuItem />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
