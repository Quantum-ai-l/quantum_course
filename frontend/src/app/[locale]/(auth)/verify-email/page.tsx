"use client";

import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Notice } from "@/components/ui/Notice";
import { Link } from "@/i18n/routing";
import { useAuthErrorText } from "@/lib/use-api-error";

/**
 * Сюда Better Auth возвращает после ссылки из письма: при успехе почта подтверждена
 * и пользователь уже вошёл, при ошибке в адресе ?error=INVALID_TOKEN / TOKEN_EXPIRED.
 */
function Result() {
  const t = useTranslations("auth");
  const authError = useAuthErrorText();
  const error = useSearchParams().get("error");

  if (error) {
    return (
      <div className="mt-6 flex flex-col gap-6">
        <Notice kind="error">{authError({ code: error.toUpperCase() })}</Notice>
        <Link href="/login" className="text-primary hover:underline">
          {t("toLogin")}
        </Link>
      </div>
    );
  }
  return (
    <div className="mt-6 flex flex-col gap-6">
      <Notice kind="success">{t("verifyDone")}</Notice>
      <Link href="/" className="text-primary hover:underline">
        {t("toHome")}
      </Link>
    </div>
  );
}

export default function VerifyEmailPage() {
  const t = useTranslations("auth");
  return (
    <>
      <h1 className="font-serif text-h3">{t("verifyTitle")}</h1>
      <Suspense>
        <Result />
      </Suspense>
    </>
  );
}
