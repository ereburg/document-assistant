"use client";
import { useSearchParams } from "next/navigation";
import { authPath } from "@/entities/session";
import Link from "next/link";
import { AccountFrame } from "@/widgets/account/ui/account-frame";
import { DemoLoginButton } from "@/features/demo-login";
import { OAuthButtons } from "@/features/oauth-sign-in";
import { LoginForm } from "@/features/email-auth";
export function LoginPage() {
  const params = useSearchParams();
  return (
    <AccountFrame>
      <section>
        <h1>Войти в Контекст</h1>
        <p>Задавайте вопросы своим документам и проверяйте ответы по цитатам.</p>
        <LoginForm />
        <OAuthButtons />
        <div className="or">или</div>
        <DemoLoginButton />
        <div className="mt-5 text-center text-sm text-primary">
          <Link href={authPath("/register", params.get("next"))}>Создать аккаунт</Link>
        </div>
      </section>
    </AccountFrame>
  );
}
