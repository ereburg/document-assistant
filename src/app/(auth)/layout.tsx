import { RedirectIfAuthenticated } from "@/_app/layouts/session-gates";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <RedirectIfAuthenticated>{children}</RedirectIfAuthenticated>;
}
