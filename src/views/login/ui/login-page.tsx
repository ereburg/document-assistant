"use client";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, Clock3, Github, ShieldCheck } from "lucide-react";
import { authPath, type AuthProvidersDto } from "@/entities/session";
import Link from "next/link";
import { DemoLoginButton } from "@/features/demo-login";
import { OAuthButtons } from "@/features/oauth-sign-in";
import { LoginForm } from "@/features/email-auth";
import { Mark } from "@/shared/ui/context/brand";
import { ThemeToggle } from "@/shared/ui/context/theme-toggle";
import { Button } from "@/shared/ui/button";
import { Overlay } from "./overlay";
import { ExamplePreview } from "./example-preview";
import "./entry.css";

const repo = "https://github.com/ereburg/document-assistant";

function About() {
  return (
    <Overlay
      title="О проекте"
      trigger={
        <Button variant="ghost" className="entry-about">
          О проекте
        </Button>
      }
    >
      <p>
        «Контекст» ищет ответы в PDF, DOCX и Markdown. Для сканов он распознаёт текст и сохраняет координаты
        слов, чтобы выделить цитату на странице.
      </p>
      <p>Next.js · PostgreSQL · pgvector · Tesseract</p>
      <Button asChild variant="outline" className="w-full">
        <a href={repo + "/blob/main/docs/portfolio.md"} target="_blank" rel="noopener noreferrer">
          Технический кейс <ArrowUpRight />
        </a>
      </Button>
      <Button asChild variant="outline" className="mt-3 w-full">
        <a href={repo} target="_blank" rel="noopener noreferrer">
          Исходный код <Github />
        </a>
      </Button>
    </Overlay>
  );
}

function Account({ access }: { access: AuthProvidersDto }) {
  const params = useSearchParams();
  if (!access.emailPassword && !access.github && !access.google) return null;
  return (
    <Overlay
      title="Войти в Контекст"
      initial={params.has("error") || params.get("account") === "1"}
      trigger={
        <Button variant="outline" className="entry-login">
          Войти
        </Button>
      }
    >
      <div className="entry-form">
        {access.emailPassword ? (
          <LoginForm />
        ) : (
          params.has("error") && <p role="status">Не удалось войти. Выберите способ входа.</p>
        )}
        <OAuthButtons />
        {access.registration && <Link href={authPath("/register", params.get("next"))}>Создать аккаунт</Link>}
      </div>
    </Overlay>
  );
}

export function LoginPage({ access }: { access: AuthProvidersDto }) {
  const ended = useSearchParams().get("ended") === "1";
  return (
    <div className="entry">
      <header>
        <div className="entry-brand">
          <Mark />
          Контекст
        </div>
        <nav aria-label="О приложении">
          <About />
          <a className="entry-git" href={repo} target="_blank" rel="noopener noreferrer" aria-label="GitHub">
            <Github size={18} />
            <span>GitHub</span>
          </a>
          <ThemeToggle />
          <Account access={access} />
        </nav>
      </header>
      <main>
        <section className="entry-copy">
          {ended && <p role="status">Сессия завершена. Войдите снова или откройте новое демо.</p>}
          <h1>
            От вопроса
            <br />
            до <em>точной цитаты</em>
          </h1>
          <p>Контекст находит ответ в документах и выделяет нужную строку в оригинале. Даже если это скан.</p>
          <DemoLoginButton primary />
          <div className="entry-note">
            <Clock3 size={16} />
            Без регистрации <span aria-hidden="true">·</span> Доступ на 24 часа
          </div>
        </section>
        <ExamplePreview />
      </main>
      <footer>
        <Overlay
          title="Как хранятся данные"
          trigger={
            <Button variant="ghost">
              <ShieldCheck />
              Только тестовые данные
            </Button>
          }
        >
          <p>
            Через 24 часа доступ к демо закроется. При следующей очистке удалятся временный аккаунт, файлы и
            история.
          </p>
          <p>
            Используйте только тестовые данные. В облачном режиме вопрос, история и фрагменты документов могут
            передаваться провайдеру. Примеры на экране входа работают локально.
          </p>
        </Overlay>
        <About />
      </footer>
    </div>
  );
}
