"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { TextField } from "@/components/ui/TextField";
import { Link, usePathname, useRouter } from "@/i18n/routing";
import { authClient } from "@/lib/auth-client";

const LOCALES = [
  { code: "kk", label: "ҚАЗ" },
  { code: "ru", label: "РУС" },
  { code: "en", label: "ENG" },
] as const;

type Account = { providerId: string };

/**
 * Настройки профиля — настоящие вызовы Better Auth:
 * имя (updateUser), язык (поле locale в профиле + переключение адреса), способы входа (listAccounts).
 */
export function ProfileSettings({ initialName }: { initialName: string }) {
  const t = useTranslations("app.profile");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  const [name, setName] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"saved" | "error" | null>(null);
  const [accounts, setAccounts] = useState<Account[] | null>(null);

  useEffect(() => {
    authClient
      .listAccounts()
      .then(({ data }) => setAccounts((data as Account[] | null) ?? []))
      .catch(() => setAccounts([]));
  }, []);

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    const value = name.trim();
    if (!value) return;
    setSaving(true);
    setStatus(null);
    const { error } = await authClient.updateUser({ name: value });
    setSaving(false);
    setStatus(error ? "error" : "saved");
    if (!error) router.refresh();
  }

  async function changeLocale(code: string) {
    // Язык запоминается в профиле и в cookie (ТЗ фронтенда, 7); cookie ставит next-intl при переходе
    await authClient.updateUser({ locale: code } as Record<string, unknown>);
    router.replace(pathname, { locale: code });
  }

  const hasPassword = accounts?.some((a) => a.providerId === "credential");

  return (
    <div className="flex flex-col border-t border-line">
      {/* Имя */}
      <form onSubmit={saveName} className="flex flex-col gap-4 border-b border-line py-6 md:flex-row md:items-end">
        <TextField
          label={t("name")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={100}
          required
          className="w-full max-w-90"
        />
        <Button type="submit" variant="secondary" loading={saving} disabled={name.trim() === initialName}>
          {t("save")}
        </Button>
        <div aria-live="polite" className="md:pb-2">
          {status === "saved" && <span className="text-success">{t("saved")}</span>}
          {status === "error" && <Notice kind="error">{t("saveError")}</Notice>}
        </div>
      </form>

      {/* Язык */}
      <div className="flex flex-col gap-4 border-b border-line py-6 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-1">
          <p className="font-medium text-ink">{t("language")}</p>
          <p className="text-muted">{t("languageHint")}</p>
        </div>
        <div role="group" aria-label={t("language")} className="inline-flex rounded border border-line">
          {LOCALES.map((l) => (
            <button
              key={l.code}
              type="button"
              lang={l.code}
              aria-pressed={l.code === locale}
              onClick={() => changeLocale(l.code)}
              className={`h-11 px-4 font-mono text-code ${
                l.code === locale ? "bg-primary text-white" : "text-text hover:bg-surface"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>

      {/* Способы входа и пароль */}
      <div className="flex flex-col gap-4 border-b border-line py-6 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-1">
          <p className="font-medium text-ink">{t("signIn")}</p>
          <p className="text-muted">
            {accounts === null
              ? "…"
              : accounts.length === 0
                ? "—"
                : accounts.map((a) => t(`provider.${a.providerId}` as "provider.credential")).join(", ")}
          </p>
        </div>
        {hasPassword && (
          <Link
            href="/forgot-password"
            className="inline-flex h-11 items-center justify-center rounded border border-ink px-6 font-medium text-ink hover:bg-surface"
          >
            {t("changePassword")}
          </Link>
        )}
      </div>
    </div>
  );
}
