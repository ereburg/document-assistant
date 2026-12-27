import { authPageAccess } from "@/_app/layouts/session-gates";
import { Suspense } from "react";
import { LoginPage } from "@/views/login";

export { portfolioMetadata as generateMetadata } from "@/_app/portfolio-metadata";

export default async function Page() {
  const access = await authPageAccess();
  return (
    <Suspense>
      <LoginPage access={access} />
    </Suspense>
  );
}
