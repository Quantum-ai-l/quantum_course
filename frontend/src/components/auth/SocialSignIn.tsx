"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { siApple, siGithub, siGoogle } from "simple-icons";
import { authClient } from "@/lib/auth-client";
import type { SocialProvider } from "@/lib/auth";

const NAMES: Record<SocialProvider, string> = {
  google: "Google",
  microsoft: "Microsoft",
  apple: "Apple",
  github: "GitHub",
};

/** Монохромный логотип 20 px цвета текста. */
function Logo({ provider }: { provider: SocialProvider }) {
  if (provider === "microsoft") {
    return (
      <svg viewBox="0 0 20 20" width={20} height={20} className="shrink-0" aria-hidden="true" fill="currentColor">
        <rect x="1" y="1" width="8.5" height="8.5" />
        <rect x="10.5" y="1" width="8.5" height="8.5" />
        <rect x="1" y="10.5" width="8.5" height="8.5" />
        <rect x="10.5" y="10.5" width="8.5" height="8.5" />
      </svg>
    );
  }
  const icon = { google: siGoogle, apple: siApple, github: siGithub }[provider];
  return (
    <svg viewBox="0 0 24 24" width={20} height={20} className="shrink-0" aria-hidden="true" fill="currentColor">
      <path d={icon.path} />
    </svg>
  );
}

/**
 * Кнопки входа через провайдеров (ТЗ фронтенда, 4.3): вторичные, с контуром,
 * только включённые на сервере. Вход и регистрация через провайдера — одно действие.
 */
export function SocialSignIn({ providers, next }: { providers: SocialProvider[]; next: string }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const [busy, setBusy] = useState<SocialProvider | null>(null);

  if (providers.length === 0) return null;

  const start = async (provider: SocialProvider) => {
    setBusy(provider);
    // при успехе браузер уходит к провайдеру; сюда возвращаемся только при ошибке
    const { error } = await authClient.signIn.social({
      provider,
      callbackURL: `/${locale}${next === "/" ? "" : next}`,
      errorCallbackURL: `/${locale}/login?error=social`,
    });
    if (error) setBusy(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        {providers.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => start(p)}
            disabled={busy !== null}
            aria-busy={busy === p || undefined}
            className="inline-flex h-11 w-full items-center justify-center gap-4 rounded border border-ink bg-white px-6 font-medium text-ink transition-colors hover:bg-surface disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Logo provider={p} />
            {t("continueWith", { provider: NAMES[p] })}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-4 text-label uppercase text-muted" role="separator">
        <span className="h-px flex-1 bg-line" />
        {t("or")}
        <span className="h-px flex-1 bg-line" />
      </div>
    </div>
  );
}
