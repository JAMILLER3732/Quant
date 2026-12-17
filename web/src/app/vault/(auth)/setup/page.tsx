import { Suspense } from "react";
import AuthForm from "@/components/vault/AuthForm";

export default function Page() {
  return (
    <Suspense>
      <AuthForm mode="setup" />
    </Suspense>
  );
}
