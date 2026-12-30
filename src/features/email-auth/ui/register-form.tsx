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
    <form aria-busy={pending} className="grid gap-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <div className="grid gap-2">
        <Label htmlFor="register-name">Имя</Label>
        <Input
          id="register-name"
          required
          aria-invalid={Boolean(form.formState.errors.name)}
          aria-describedby={form.formState.errors.name ? "register-name-error" : undefined}
          autoComplete="name"
          disabled={pending}
          {...form.register("name")}
        />
        <FieldError id="register-name-error">{form.formState.errors.name?.message}</FieldError>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="register-email">Email</Label>
        <Input
          id="register-email"
          required
          aria-invalid={Boolean(form.formState.errors.email)}
          aria-describedby={form.formState.errors.email ? "register-email-error" : undefined}
          placeholder="name@example.com"
          type="email"
          autoComplete="email"
          disabled={pending}
          {...form.register("email")}
        />
        <FieldError id="register-email-error">{form.formState.errors.email?.message}</FieldError>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="register-password">Пароль</Label>
        <Input
          id="register-password"
          required
          aria-invalid={Boolean(form.formState.errors.password)}
          aria-describedby={form.formState.errors.password ? "register-password-error" : undefined}
          placeholder="Не менее 8 символов"
          type={visible ? "text" : "password"}
          autoComplete="new-password"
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
        <FieldError id="register-password-error">{form.formState.errors.password?.message}</FieldError>
      </div>
      <Button type="submit" busy={pending}>
        {pending ? "Создаём аккаунт…" : "Зарегистрироваться"}
      </Button>
    </form>
  );
}
