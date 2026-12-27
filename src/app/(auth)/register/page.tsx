import { authPageAccess } from "@/_app/layouts/session-gates";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { RegisterPage } from "@/views/register";

export default async function Page() {
  const access = await authPageAccess();
  if (!access.registration) redirect("/login");
  return (
    <Suspense>
      <RegisterPage />
    </Suspense>
  );
}
