"use client";

import Link from "next/link";
import { DemoLoginButton } from "@/features/demo-login";
import { RegisterForm } from "@/features/email-auth";
import { OAuthButtons } from "@/features/oauth-sign-in";
import { ThemeToggle } from "@/features/toggle-theme";
import { routes } from "@/shared/config/routes";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Separator } from "@/shared/ui/separator";

export function RegisterPage() {
  return (
    <div className="relative flex h-dvh items-center justify-center overflow-auto bg-background px-4 py-10">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Регистрация</CardTitle>
          <CardDescription>
            Создайте аккаунт, чтобы хранить документы отдельно от других пользователей.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <RegisterForm />
          <OAuthButtons />
          <div className="flex items-center gap-3">
            <Separator className="flex-1" />
            <span className="text-xs text-muted-foreground">или</span>
            <Separator className="flex-1" />
          </div>
          <DemoLoginButton />
          <p className="text-center text-sm text-muted-foreground">
            Уже есть аккаунт?{" "}
            <Link
              href={routes.login}
              className="cursor-pointer font-medium text-foreground underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              Войти
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
