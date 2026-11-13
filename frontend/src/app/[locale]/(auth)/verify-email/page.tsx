"use client";

import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Notice } from "@/components/ui/Notice";
import { Link } from "@/i18n/routing";
import { api, ApiError } from "@/lib/api";
import { useApiErrorText } from "@/lib/use-api-error";

function Verify() {
  const t = useTranslations("auth");
  const errorText = useApiErrorText();
  const token = useSearchParams().get("token");
  const [state, setState] = useState<"pending" | "ok" | { error: string }>("pending");
  const started = useRef(false); // в StrictMode эффект вызывается дважды, а ссылка одноразовая

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!token) {
      setState({ error: errorText(new ApiError(400, "TOKEN_INVALID")) });
      return;
    }
    api("/auth/verify-email", { method: "POST", body: { token }, retry: false })
      .then(() => setState("ok"))
      .catch((err) => setState({ error: errorText(err) }));
  }, [token, errorText]);

  if (state === "pending") return <p className="mt-6 text-muted">{t("verifyPending")}</p>;
  if (state === "ok")
    return (
      <div className="mt-6 flex flex-col gap-6">
        <Notice kind="success">{t("verifyDone")}</Notice>
        <Link href="/login" className="text-primary hover:underline">
          {t("toLogin")}
        </Link>
      </div>
    );
  return (
    <div className="mt-6 flex flex-col gap-6">
      <Notice kind="error">{state.error}</Notice>
      <Link href="/register" className="text-primary hover:underline">
        {t("toRegister")}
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
        <Verify />
      </Suspense>
    </>
  );
}
