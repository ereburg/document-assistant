"use client";
import { useSearchParams } from "next/navigation";
import { authPath } from "@/entities/session";
import Link from "next/link";
import { AccountFrame } from "@/widgets/account/ui/account-frame";
import { DemoLoginButton } from "@/features/demo-login";
import { OAuthButtons } from "@/features/oauth-sign-in";
import { RegisterForm } from "@/features/email-auth";
export function RegisterPage() {
  const params = useSearchParams();
  return (
    <AccountFrame>
      <section>
        <h1>Создать аккаунт</h1>
        <p>Задавайте вопросы своим документам и проверяйте ответы по цитатам.</p>
        <RegisterForm />
        <OAuthButtons />
        <div className="or">или</div>
        <DemoLoginButton />
        <div className="mt-5 text-center text-sm text-primary">
          <Link
            href={authPath("/login", params.get("next")) + (params.get("next") ? "&" : "?") + "account=1"}
          >
            Уже есть аккаунт? Войти
          </Link>
        </div>
      </section>
    </AccountFrame>
  );
}
