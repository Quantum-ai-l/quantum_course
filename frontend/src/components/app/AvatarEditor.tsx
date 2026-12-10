"use client";

import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ConfirmDialog } from "@/components/admin/ui";
import { ImageUploadButton } from "@/components/ui/ImageUploadButton";
import { api, ApiError, uploadImage } from "@/lib/api";
import { announceAvatar, avatarSrc, isOwnAvatar, useMyAvatar } from "@/lib/use-avatar";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/**
 * Круг 96 px с фото или инициалами и кнопки «Загрузить фото» / «Заменить» / «Удалить»
 * (ТЗ фронтенда, 5.7). Удалить можно только загруженное на платформе: аватар провайдера остаётся.
 */
export function AvatarEditor({ name, providerImage }: { name: string; providerImage: string | null }) {
  const t = useTranslations("app.profile");
  const te = useTranslations("errors");
  const fromApi = useMyAvatar(true);
  // пока /me не ответил — картинка провайдера из сессии
  const url = fromApi === undefined ? providerImage : fromApi;
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const own = isOwnAvatar(url);

  const remove = async () => {
    setRemoving(false);
    setBusy(true);
    setError(null);
    try {
      await api("/me/avatar", { method: "DELETE" });
      // после удаления может остаться аватар провайдера — берём актуальный из /me
      const me = await api<{ avatar_url?: string | null }>("/me");
      announceAvatar(me.avatar_url ?? null);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "NETWORK_ERROR";
      setError(te.has(code) ? te(code) : te("UNKNOWN"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-6">
      <span className="inline-flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full border border-ink font-mono text-h3 text-ink">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarSrc(url, 256)} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
        ) : (
          <span aria-hidden="true">{initials(name)}</span>
        )}
      </span>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-4">
          <ImageUploadButton
            kind="avatar"
            label={url ? t("avatarReplace") : t("avatarUpload")}
            disabled={busy}
            onUpload={async (blob) => {
              const me = await uploadImage<{ avatar_url?: string | null }>("/me/avatar", blob);
              announceAvatar(me.avatar_url ?? null);
            }}
          />
          {own && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setRemoving(true)}
              className="inline-flex h-11 items-center gap-2 rounded border border-line px-4 text-danger hover:border-danger disabled:opacity-40"
            >
              <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} /> {t("avatarDelete")}
            </button>
          )}
        </div>
        {error && (
          <p role="alert" className="text-code text-danger">
            {error}
          </p>
        )}
      </div>
      {removing && (
        <ConfirmDialog
          title={t("avatarDeleteTitle")}
          text={t("avatarDeleteText")}
          confirm={t("avatarDelete")}
          danger
          onConfirm={() => void remove()}
          onCancel={() => setRemoving(false)}
        />
      )}
    </div>
  );
}
