"use client";

import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/routing";
import { clearApiToken } from "@/lib/api";
import { authClient } from "@/lib/auth-client";

/**
 * Правая часть шапки: «Войти» для гостя, имя и «Выйти» после входа.
 * Роль подписывается только у администратора — пользователь видит лишь своё имя.
 */
export function UserMenu() {
  const t = useTranslations("nav");
  const { data, isPending } = authClient.useSession();
  const router = useRouter();

  // Пока проверяется сессия — пустое место той же ширины, без мигания кнопки.
  if (isPending) return <span className="inline-block h-11 w-24" aria-hidden="true" />;

  if (!data) {
    return (
      <Link
        href="/login"
        className="inline-flex h-11 items-center rounded border border-ink px-4 text-ink hover:bg-surface"
      >
        {t("login")}
      </Link>
    );
  }

  const { user } = data;
  return (
    <div className="flex items-center gap-4">
      <span className="hidden flex-col text-right sm:flex">
        <span className="font-medium text-ink">{user.name}</span>
        {user.role === "admin" && <span className="text-label uppercase text-muted">{t("admin")}</span>}
      </span>
      <button
        type="button"
        onClick={async () => {
          await authClient.signOut();
          clearApiToken();
          router.replace("/");
          router.refresh();
        }}
        className="inline-flex h-11 items-center rounded border border-ink px-4 text-ink hover:bg-surface"
      >
        {t("logout")}
      </button>
    </div>
  );
}
