import Link from "next/link";
import { AccountFrame } from "@/widgets/account/ui/account-frame";
import { DemoLoginButton } from "@/features/demo-login";
import { OAuthButtons } from "@/features/oauth-sign-in";
import { RegisterForm } from "@/features/email-auth";
export function RegisterPage() {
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
          <Link href="/login">Уже есть аккаунт? Войти</Link>
        </div>
      </section>
    </AccountFrame>
  );
}
