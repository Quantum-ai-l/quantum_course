"use client";

import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/routing";
import { useAuth } from "@/lib/auth";

/** Правая часть шапки: «Войти» для гостя, имя и «Выйти» после входа. */
export function UserMenu() {
  const t = useTranslations("nav");
  const { user, loading, logout } = useAuth();
  const router = useRouter();

  // Пока проверяется сессия — пустое место той же ширины, без мигания кнопки.
  if (loading) return <span className="inline-block h-11 w-24" aria-hidden="true" />;

  if (!user) {
    return (
      <Link
        href="/login"
        className="inline-flex h-11 items-center rounded border border-ink px-4 text-ink hover:bg-surface"
      >
        {t("login")}
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-4">
      <span className="hidden flex-col text-right sm:flex">
        <span className="font-medium text-ink">{user.full_name}</span>
        <span className="text-label uppercase text-muted">{t(`role.${user.role}`)}</span>
      </span>
      <button
        type="button"
        onClick={async () => {
          await logout();
          router.replace("/");
        }}
        className="inline-flex h-11 items-center rounded border border-ink px-4 text-ink hover:bg-surface"
      >
        {t("logout")}
      </button>
    </div>
  );
}
