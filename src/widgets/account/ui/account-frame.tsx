import Link from "next/link";
import { Mark } from "@/shared/ui/context/brand";
import { ThemeToggle } from "@/shared/ui/context/theme-toggle";
import { BackIcon } from "@/shared/ui/icons";
export function AccountFrame({
  children,
  settings = false,
}: {
  children: React.ReactNode;
  settings?: boolean;
}) {
  return (
    <div className="account-root">
      <header>
        <Link className="account-link" href={settings ? "/chat" : "/login"}>
          <strong>
            <Mark />
            Контекст
          </strong>
        </Link>
        {settings && (
          <Link className="back" href="/chat">
            <BackIcon />К чату
          </Link>
        )}
        <ThemeToggle />
      </header>
      <main className={settings ? "settings" : "login"}>{children}</main>
    </div>
  );
}
