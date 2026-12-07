import { useTranslations } from "next-intl";
import { StatusDot } from "@/components/ui/StatusDot";
import type { LabState } from "@/lib/demo";

const TONE = { not_started: "muted", draft: "primary", accepted: "success" } as const;

/** Статус лабораторной: «Не начата», «В работе», «Засчитана» — точкой и текстом. */
export function LabStatus({ state }: { state: LabState }) {
  const t = useTranslations("app.labStatus");
  return <StatusDot tone={TONE[state]}>{t(state)}</StatusDot>;
}
