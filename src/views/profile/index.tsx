"use client";
import { usePersonalKeys } from "@/entities/session";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { authClient, sessionIsDemo } from "@/shared/api/auth-client";
import { AccountFrame } from "@/widgets/account/ui/account-frame";
import { ThemeToggle } from "@/shared/ui/context/theme-toggle";
import { LlmSettingsButton } from "@/features/llm-settings";
import { fetchByokSettings } from "@/features/llm-settings/api/test-provider";
import { Compass, UserRound, KeyRound, LogOut, ChevronRight, ShieldCheck, Monitor } from "lucide-react";
export function Profile() {
  const personalKeys = usePersonalKeys();
  const [selected, select] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(location.search).has("keys"),
  );
  const keys = personalKeys && selected;
  const { data } = authClient.useSession();
  const user = data?.user;
  const demo = sessionIsDemo(user);
  const query = useQuery({
    queryKey: ["keys", user?.id],
    enabled: personalKeys && !!user && !demo,
    queryFn: fetchByokSettings,
    staleTime: 0,
  });
  const logout = async () => {
    await authClient.signOut();
    sessionStorage.removeItem("da-active-conversation");
    location.replace("/login");
  };
  if (!user) return <p role="status">Открываем профиль…</p>;
  return (
    <AccountFrame settings>
      <aside>
        <h3>Настройки</h3>
        <button
          className={!keys ? "chosen" : ""}
          onClick={() => {
            select(false);
            if (personalKeys && !demo) void query.refetch();
          }}
        >
          <UserRound />
          Профиль
        </button>
        {personalKeys && (
          <button className={keys ? "chosen" : ""} onClick={() => select(true)}>
            <KeyRound />
            Ключи API
          </button>
        )}
        <button className="out" onClick={logout}>
          <LogOut />
          Выйти
        </button>
      </aside>
      <section key={String(keys)}>
        <h1>{keys ? "Ключи API" : "Профиль"}</h1>
        {keys ? (
          demo ? (
            <>
              <p>Свои ключи можно добавить в личном аккаунте.</p>
              <button className="primary" onClick={logout}>
                Войти в аккаунт
              </button>
            </>
          ) : query.isError ? (
            <button onClick={() => query.refetch()}>Повторить загрузку</button>
          ) : query.data ? (
            <LlmSettingsButton initial={query.data.providers} />
          ) : (
            <p>Загрузка…</p>
          )
        ) : (
          <>
            <div className="identity">
              <b>
                {user.name
                  .split(" ")
                  .slice(0, 2)
                  .map((x) => x[0])
                  .join("")}
              </b>
              <div className="min-w-0 wrap-anywhere">
                <h2>{user.name}</h2>
                <small>{demo ? "Временная сессия" : user.email}</small>
              </div>
            </div>
            <h4>Рабочее пространство</h4>
            <div className="row">
              <Monitor />
              <span>Оформление</span>
              <ThemeToggle label />
            </div>
            {personalKeys && (
              <button className="row" onClick={() => select(true)}>
                <KeyRound />
                <span>Ключи API</span>
                <small>
                  {demo
                    ? "Только в аккаунте"
                    : (query.data?.providers.filter((x) => x.isConfigured).length ?? 0) + " из 4"}
                </small>
                <ChevronRight />
              </button>
            )}
            <Link href="/chat?tour=1" className="row">
              <Compass />
              <span>Знакомство с Контекстом</span>
              <ChevronRight />
            </Link>
            <div className="info">
              <ShieldCheck />
              {demo
                ? "Ваши файлы и чаты доступны только в этой временной сессии."
                : "Ваши документы и история доступны только вам. Примеры из демо видны всем."}
            </div>
          </>
        )}
        <button className="mobile-out" onClick={logout}>
          <LogOut />
          Выйти
        </button>
      </section>
    </AccountFrame>
  );
}
