"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { useRouter } from "@/i18n/routing";
import { api } from "@/lib/api";
import { useApiErrorText } from "@/lib/use-api-error";

/**
 * «Записаться на курс» / «Вернуться к курсу» (ТЗ фронтенда, 5.0а): POST /disciplines/{id}/enroll,
 * затем — переход на href (или обновление страницы, если href не задан).
 */
export function EnrollButton({
  disciplineId,
  href,
  label,
  variant = "primary",
  full = false,
}: {
  disciplineId: string;
  href?: string;
  label: string;
  variant?: "primary" | "secondary";
  full?: boolean;
}) {
  const router = useRouter();
  const errorText = useApiErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant={variant}
        full={full}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await api(`/disciplines/${disciplineId}/enroll`, { method: "POST" });
            if (href) router.push(href);
            router.refresh();
          } catch (e) {
            setError(e);
            setBusy(false);
          }
        }}
      >
        {label}
      </Button>
      {error !== null && <Notice kind="error">{errorText(error)}</Notice>}
    </div>
  );
}

/**
 * «Отложить курс» мелким текстом под главной кнопкой; подтверждение — на месте,
 * без системного диалога: «Курс уйдёт из „Моих курсов“, прогресс сохранится».
 */
/** center — ссылка по центру под кнопкой (панель курса); иначе по левому краю */
export function PostponeCourse({ disciplineId, center = false }: { disciplineId: string; center?: boolean }) {
  const t = useTranslations("syllabus");
  const router = useRouter();
  const errorText = useApiErrorText();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={`${center ? "self-center" : "self-start"} text-code text-muted underline-offset-4 hover:text-ink hover:underline`}>
        {t("postpone")}
      </button>
    );
  }
  return (
    <div role="group" aria-label={t("postpone")} className="flex flex-col gap-2 rounded border border-line p-4">
      <p className="text-code text-ink">{t("postponeConfirm")}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await api(`/disciplines/${disciplineId}/postpone`, { method: "POST" });
              setAsking(false);
              router.refresh();
            } catch (e) {
              setError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          {t("postponeYes")}
        </Button>
        <Button variant="secondary" onClick={() => setAsking(false)} className="border-line">
          {t("cancel")}
        </Button>
      </div>
      {error !== null && <Notice kind="error">{errorText(error)}</Notice>}
    </div>
  );
}
