import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LabWork } from "@/components/lab/LabWork";
import { getLab, tr } from "@/lib/demo";
import { getCurrentUser } from "@/lib/session";

type Params = Promise<{ locale: string; labId: string; step: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, labId } = await params;
  const data = await getLab(labId);
  return data ? { title: `${tr(data.lab.title, locale)} · QazQuantum`, robots: { index: false } } : {};
}

/** Лабораторная работа (экран 11): раздел защищён middleware, данные пользователя — из сессии. */
export default async function LabPage({ params }: { params: Params }) {
  const { locale, labId, step } = await params;
  setRequestLocale(locale);
  const data = await getLab(labId);
  const n = Number(step);
  if (!data || !Number.isInteger(n) || n < 1) notFound();

  const user = await getCurrentUser();
  if (!user) notFound(); // гостя сюда не пускает middleware
  const t = await getTranslations("lesson");
  const { discipline, lab, details } = data;
  const labAccess = Boolean((user as { labAccess?: boolean }).labAccess);

  return (
    <LabWork
      labId={lab.id}
      step={n}
      storageKey={`qq.lab.${user.id}.${lab.id}`}
      title={t("labTitle", { number: lab.number, title: tr(lab.title, locale) })}
      goal={tr(lab.goal, locale)}
      theory={tr(details.theory, locale)}
      lessons={details.lessons
        .map((num) => discipline.lessons.find((l) => l.number === num))
        .filter((l) => l !== undefined)
        .map((l) => ({
          href: `/disciplines/${discipline.slug}/lessons/${l.slug}`,
          label: `${t("lessonN", { number: l.number })}. ${tr(l.title, locale)}`,
        }))}
      requiresDevice={lab.requiresDevice}
      device={lab.device}
      minFidelity={lab.minFidelity}
      labAccess={labAccess}
      details={{ starter: details.starter, reference: details.reference, demoRun: details.demoRun, quiz: details.quiz }}
    />
  );
}
