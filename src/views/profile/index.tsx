"use client";
import { Avatar, Tabs, tabPanel, Skeleton } from "@/shared/ui/states";
import { Action } from "@/shared/ui/button";
import { Alert } from "@/shared/ui/feedback";
import { useAccountLogin, usePersonalKeys } from "@/entities/session";
import { leaveWorkspace, useSessionExit } from "@/features/session-exit";
import Link from "next/link";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { authClient, sessionIsDemo } from "@/shared/api/auth-client";
import { AccountFrame } from "@/widgets/account/ui/account-frame";
import { ThemeToggle } from "@/shared/ui/context/theme-toggle";
import { LlmSettingsButton } from "@/features/llm-settings";
import { fetchByokSettings } from "@/features/llm-settings/api/test-provider";
import { Compass, UserRound, KeyRound, LogOut, ChevronRight, ShieldCheck, Monitor } from "lucide-react";
const compact = "(max-width: 700px)";
function subscribe(notify: () => void) {
  const media = matchMedia(compact);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}
export function Profile() {
  const panel = useId();
  const mobile = useSyncExternalStore(
    subscribe,
    () => matchMedia(compact).matches,
    () => false,
  );

  const personalKeys = usePersonalKeys();
  const accountLogin = useAccountLogin();
  const exit = useSessionExit();
  const [selected, select] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(location.search).has("keys"),
  );
  const keys = personalKeys && selected;
  const { data, isPending, error, refetch } = authClient.useSession();
  const user = data?.user;
  const demo = sessionIsDemo(user);
  const query = useQuery({
    queryKey: ["keys", user?.id],
    enabled: personalKeys && !!user && !demo,
    queryFn: fetchByokSettings,
    staleTime: 0,
  });
  useEffect(() => {
    if (!isPending && !error && !user && !exit.busy) leaveWorkspace("/login?ended=1");
  }, [isPending, error, user, exit.busy]);
  if (!user && error && !exit.busy)
    return (
      <AccountFrame settings>
        <section>
          <Alert tone="error">Не удалось проверить сессию. Проверьте соединение.</Alert>
          <Action className="primary" onClick={() => void refetch()}>
            Повторить
          </Action>
        </section>
      </AccountFrame>
    );
  if (!user) return <p role="status">{isPending ? "Открываем профиль…" : "Переходим ко входу…"}</p>;
  const signOut = (
    <Action
      className="out"
      data-danger={demo ? "" : undefined}
      disabled={exit.busy}
      onClick={demo ? () => exit.prompt("login") : exit.logout}
    >
      <LogOut />
      {exit.busy ? "Выходим…" : demo ? "Выйти из демо" : "Выйти"}
    </Action>
  );
  return (
    <>
      <AccountFrame settings>
        <aside>
          <h3>Настройки</h3>
          {personalKeys ? (
            <Tabs
              panelId={panel}
              orientation={mobile ? "horizontal" : "vertical"}
              label="Настройки"
              value={keys ? "keys" : "profile"}
              items={[
                {
                  value: "profile",
                  label: (
                    <>
                      <UserRound />
                      Профиль
                    </>
                  ),
                },
                {
                  value: "keys",
                  label: (
                    <>
                      <KeyRound />
                      Ключи API
                    </>
                  ),
                },
              ]}
              onChange={(next) => {
                select(next === "keys");
                if (next === "profile" && !demo) void query.refetch();
              }}
            />
          ) : (
            <span className="current-profile">
              <UserRound />
              Профиль
            </span>
          )}
          {!mobile && signOut}
        </aside>
        <section {...(personalKeys ? tabPanel(panel, keys ? "keys" : "profile") : {})}>
          <div className="profile-title">
            <h1>{keys ? "Ключи API" : "Профиль"}</h1>
            {mobile && signOut}
          </div>
          {exit.error && !demo && (
            <div role="alert" className="exit-error">
              {exit.error}
              <Action className="out" onClick={exit.logout}>
                Повторить выход
              </Action>
            </div>
          )}
          {keys ? (
            demo ? (
              <>
                <p>Свои ключи можно добавить в личном аккаунте.</p>
                {accountLogin && (
                  <Action className="primary" onClick={() => exit.prompt("account")}>
                    Войти в аккаунт
                  </Action>
                )}
              </>
            ) : query.isError ? (
              <Action onClick={() => query.refetch()}>Повторить загрузку</Action>
            ) : query.data ? (
              <LlmSettingsButton initial={query.data.providers} />
            ) : (
              <div role="status">
                <span className="sr-only">Загрузка…</span>
                <Skeleton className="h-24" />
              </div>
            )
          ) : (
            <>
              <div className="identity">
                <Avatar name={user.name} decorative />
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
                <Action className="row" onClick={() => select(true)}>
                  <KeyRound />
                  <span>Ключи API</span>
                  <small>
                    {demo
                      ? "Только в аккаунте"
                      : (query.data?.providers.filter((x) => x.isConfigured).length ?? 0) + " из 4"}
                  </small>
                  <ChevronRight />
                </Action>
              )}
              <Link href="/chat?tour=1" className="row">
                <Compass />
                <span>Как это работает</span>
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
        </section>
      </AccountFrame>
      {exit.confirmation}
    </>
  );
}
