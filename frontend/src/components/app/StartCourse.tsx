"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useRouter } from "@/i18n/routing";
import { api } from "@/lib/api";

/**
 * «Начать обучение» (ТЗ, 3: запись создаётся этой кнопкой): POST /disciplines/{id}/enroll,
 * затем — первое занятие. Если запись не удалась, всё равно открываем занятие:
 * прогресс при чтении сам запишет пользователя на курс.
 */
export function StartCourse({ disciplineId, href, label }: { disciplineId: string; href: string; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await api(`/disciplines/${disciplineId}/enroll`, { method: "POST" });
        } catch {
          // см. комментарий выше
        }
        router.push(href);
      }}
    >
      {label}
    </Button>
  );
}
