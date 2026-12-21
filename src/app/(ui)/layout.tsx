import { AppShell } from "@/_app";
import { RequireAuthenticated } from "@/_app/layouts/session-gates";

export default function UiLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuthenticated>
      <AppShell>{children}</AppShell>
    </RequireAuthenticated>
  );
}
