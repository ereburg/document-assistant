"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { authClient } from "@/shared/api/auth-client";
import { nextPath } from "../model/next-path";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { toast } from "@/shared/ui/toast";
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
    const { error } = await authClient.signIn.email({
      email: values.email,
      password: values.password,
    });
    setPending(false);
    if (error) {
      toast.add({ type: "error", title: "Не удалось войти", description: "Проверьте email и пароль." });
      return;
    }
    router.push(nextPath(searchParams.get("next")));
    router.refresh();
  }

  return (
    <form className="grid gap-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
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
          placeholder="name@example.com"
          type="email"
          autoComplete="email"
          disabled={pending}
          {...form.register("email")}
        />
        {form.formState.errors.email ? (
          <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>
        ) : null}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="login-password">Пароль</Label>
        <Input
          id="login-password"
          placeholder="Не менее 8 символов"
          type={visible ? "text" : "password"}
          autoComplete="current-password"
          disabled={pending}
          {...form.register("password")}
        />
        <button
          type="button"
          className="reveal"
          aria-label={visible ? "Скрыть пароль" : "Показать пароль"}
          onClick={() => reveal(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
        {form.formState.errors.password ? (
          <p className="text-xs text-destructive">{form.formState.errors.password.message}</p>
        ) : null}
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Входим…" : "Войти"}
      </Button>
    </form>
  );
}
