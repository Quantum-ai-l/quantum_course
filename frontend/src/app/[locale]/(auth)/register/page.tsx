import { connection } from "next/server";
import { Suspense } from "react";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { enabledProviders } from "@/lib/auth";

export default async function Page() {
  // Список провайдеров берётся из окружения сервера при каждом запросе, а не при сборке.
  await connection();
  return (
    <Suspense>
      <RegisterForm providers={enabledProviders()} />
    </Suspense>
  );
}
