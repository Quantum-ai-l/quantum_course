"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { useAuthErrorText } from "@/lib/use-api-error";

const COOLDOWN = 60;

/** «Отправить письмо ещё раз» — не чаще раза в минуту (ТЗ фронтенда, 5.0). */
export function ResendVerification({ email, startCooldown = false }: { email: string; startCooldown?: boolean }) {
  const t = useTranslations("auth");
  const authError = useAuthErrorText();
  const locale = useLocale();
  const [left, setLeft] = useState(startCooldown ? COOLDOWN : 0);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);

  const resend = async () => {
    setLeft(COOLDOWN);
    const { error } = await authClient.sendVerificationEmail({
      email,
      callbackURL: `/${locale}/verify-email`,
    });
    setStatus(error ? authError(error) : t("resent"));
  };

  return (
    <span className="mt-2 flex flex-col gap-1">
      <button
        type="button"
        onClick={resend}
        disabled={left > 0}
        className="self-start text-primary hover:underline disabled:cursor-not-allowed disabled:text-muted disabled:no-underline"
      >
        {left > 0 ? t("resendWait", { seconds: left }) : t("resend")}
      </button>
      {status && (
        <span role="status" className="text-code text-muted">
          {status}
        </span>
      )}
    </span>
  );
}
