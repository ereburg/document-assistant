"use client";

import { Button, IconAction } from "@/shared/ui/button";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { authClient } from "@/shared/api/auth-client";

import { attemptAuth, nextPath } from "@/entities/session";

import { Input, FieldError } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import { loginSchema, type LoginValues } from "../model/schemas";

export function LoginForm() {
  const [visible, reveal] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, setPending] = useState(false);
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(values: LoginValues) {
    setPending(true);
    try {
      if (
        await attemptAuth("Не удалось войти", "Проверьте email и пароль.", async (signal) => {
          const { error } = await authClient.signIn.email({ ...values, fetchOptions: { signal } });
          return error?.status ?? 200;
        })
      ) {
        router.replace(nextPath(searchParams.get("next")));
        router.refresh();
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form aria-busy={pending} className="grid gap-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
      {searchParams.has("error") && (
        <p role="status" className="text-sm text-muted-foreground">
          {searchParams.get("error") === "access_denied"
            ? "Вход отменён. Выберите способ входа."
            : "Не удалось войти через внешний сервис. Попробуйте ещё раз."}
        </p>
      )}
      <div className="grid gap-2">
        <Label htmlFor="login-email">Email</Label>
        <Input
          id="login-email"
          required
          aria-invalid={Boolean(form.formState.errors.email)}
          aria-describedby={form.formState.errors.email ? "login-email-error" : undefined}
          placeholder="name@example.com"
          type="email"
          autoComplete="email"
          disabled={pending}
          {...form.register("email")}
        />
        <FieldError id="login-email-error">{form.formState.errors.email?.message}</FieldError>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="login-password">Пароль</Label>
        <Input
          id="login-password"
          required
          aria-invalid={Boolean(form.formState.errors.password)}
          aria-describedby={form.formState.errors.password ? "login-password-error" : undefined}
          placeholder="Не менее 8 символов"
          type={visible ? "text" : "password"}
          autoComplete="current-password"
          disabled={pending}
          {...form.register("password")}
        />
        <IconAction
          type="button"
          className="reveal"
          disabled={pending}
          label={visible ? "Скрыть пароль" : "Показать пароль"}
          onClick={() => reveal(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </IconAction>
        <FieldError id="login-password-error">{form.formState.errors.password?.message}</FieldError>
      </div>
      <Button type="submit" busy={pending}>
        {pending ? "Входим…" : "Войти"}
      </Button>
    </form>
  );
}
