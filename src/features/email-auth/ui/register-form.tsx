"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { authClient } from "@/shared/api/auth-client";

import { attemptAuth, nextPath } from "@/entities/session";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import { registerSchema, type RegisterValues } from "../model/schemas";

export function RegisterForm() {
  const [visible, reveal] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, setPending] = useState(false);
  const form = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: "", email: "", password: "" },
  });

  async function onSubmit(values: RegisterValues) {
    setPending(true);
    try {
      if (
        await attemptAuth(
          "Не удалось зарегистрироваться",
          "Проверьте данные и попробуйте ещё раз.",
          async (signal) => {
            const { error } = await authClient.signUp.email({ ...values, fetchOptions: { signal } });
            return error?.status ?? 200;
          },
        )
      ) {
        router.replace(nextPath(searchParams.get("next")));
        router.refresh();
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="grid gap-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <div className="grid gap-2">
        <Label htmlFor="register-name">Имя</Label>
        <Input id="register-name" autoComplete="name" disabled={pending} {...form.register("name")} />
        {form.formState.errors.name ? (
          <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
        ) : null}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="register-email">Email</Label>
        <Input
          id="register-email"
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
        <Label htmlFor="register-password">Пароль</Label>
        <Input
          id="register-password"
          placeholder="Не менее 8 символов"
          type={visible ? "text" : "password"}
          autoComplete="new-password"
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
        {pending ? "Создаём аккаунт…" : "Зарегистрироваться"}
      </Button>
    </form>
  );
}
