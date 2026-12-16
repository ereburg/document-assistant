import { AppShell } from "@/_app";

export default function UiLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
