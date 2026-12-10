"use client";

import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/routing";
import { clearApiToken } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { avatarSrc, useMyAvatar } from "@/lib/use-avatar";
import { Dropdown, menuItemClass } from "./Dropdown";

/** Инициалы для круга 32 px вместо аватара (спецификация, экран 14). */
function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/**
 * Правая часть шапки: «Войти» для гостя; после входа — квадрат с инициалами
 * (имя целиком не помещается рядом с навигацией), по нажатию меню с именем, почтой и пунктами «Кабинет», «Профиль», «Администрирование» (только админу), «Выйти».
 */
export function UserMenu() {
  const t = useTranslations("nav");
  const { data, isPending } = authClient.useSession();
  const router = useRouter();
  // аватар берём из GET /me (в сессии Better Auth только картинка провайдера), после загрузки в профиле обновляется по событию
  const avatar = useMyAvatar(!!data);

  // Пока проверяется сессия — пустое место той же ширины, без мигания кнопки.
  if (isPending) return <span className="inline-block h-11 w-24" aria-hidden="true" />;

  if (!data) {
    return (
      <Link
        href="/login"
        className="inline-flex h-11 items-center whitespace-nowrap rounded border border-ink px-4 text-ink hover:bg-surface"
      >
        {t("login")}
      </Link>
    );
  }

  const { user } = data;
  const isAdmin = user.role === "admin";
  const avatarUrl = avatar === undefined ? (user.image ?? null) : avatar;

  return (
    <Dropdown
      label={t("userMenu", { name: user.name })}
      trigger={
        <>
          <span
            aria-hidden="true"
            className="inline-flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border border-ink font-mono text-label font-medium tracking-normal text-ink"
          >
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarSrc(avatarUrl, 64)} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
            ) : (
              initials(user.name)
            )}
          </span>
          <ChevronDown aria-hidden="true" size={16} strokeWidth={1.5} className="text-muted" />
        </>
      }
    >
      {(close) => (
        <>
          <div className="flex flex-col border-b border-line px-4 pb-2">
            <span className="font-medium text-ink">{user.name}</span>
            <span className="truncate text-label text-muted">{user.email}</span>
            {isAdmin && <span className="pt-1 text-label uppercase text-ink">{t("admin")}</span>}
          </div>
          <Link href="/dashboard" onClick={close} className={menuItemClass}>
            {t("dashboard")}
          </Link>
          <Link href="/profile" onClick={close} className={menuItemClass}>
            {t("profile")}
          </Link>
          {isAdmin && (
            <Link href="/admin/disciplines" onClick={close} className={menuItemClass}>
              {t("adminPanel")}
            </Link>
          )}
          <div className="mt-2 border-t border-line pt-2">
            <button
              type="button"
              className={menuItemClass}
              onClick={async () => {
                close();
                await authClient.signOut();
                clearApiToken();
                router.replace("/");
                router.refresh();
              }}
            >
              {t("logout")}
            </button>
          </div>
        </>
      )}
    </Dropdown>
  );
}
