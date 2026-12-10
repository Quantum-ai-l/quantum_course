"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

const EVENT = "qq:avatar-changed";
const OWN_PREFIX = "/api/v1/files/";

/** Загруженный на платформе аватар (а не картинка провайдера входа): его можно удалить. */
export const isOwnAvatar = (url: string | null | undefined): url is string => !!url && url.startsWith(OWN_PREFIX);

/** Адрес копии нужной ширины (64 или 256); у картинки провайдера копий нет. */
export const avatarSrc = (url: string, width: 64 | 256) => (isOwnAvatar(url) ? `${url}?w=${width}` : url);

/** Сообщить меню в шапке и профилю, что аватар изменился. */
export function announceAvatar(url: string | null) {
  window.dispatchEvent(new CustomEvent<string | null>(EVENT, { detail: url }));
}

/**
 * Актуальный avatar_url из GET /me (сессия Better Auth хранит только картинку провайдера).
 * undefined — ещё грузится или запрос не удался; null — аватара нет.
 */
export function useMyAvatar(enabled: boolean): string | null | undefined {
  const [url, setUrl] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    api<{ avatar_url?: string | null }>("/me").then(
      (me) => alive && setUrl(me.avatar_url ?? null),
      () => undefined,
    );
    const onChange = (e: Event) => setUrl((e as CustomEvent<string | null>).detail);
    window.addEventListener(EVENT, onChange);
    return () => {
      alive = false;
      window.removeEventListener(EVENT, onChange);
    };
  }, [enabled]);

  return url;
}
