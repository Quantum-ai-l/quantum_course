import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LabStatus } from "@/components/app/LabStatus";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/LinkButton";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { StatusDot } from "@/components/ui/StatusDot";
import { Link } from "@/i18n/routing";
import { getDevices, getMyLabs, tr } from "@/lib/demo";
import { getCurrentUser } from "@/lib/session";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "app.labs" });
  return { title: `${t("title")} · QazQuantum` };
}

// Зелёный в палитре только для «верно», поэтому свободное устройство — синим (спецификация, раздел 5)
const DEVICE_TONE = { available: "primary", busy: "ink", maintenance: "muted", offline: "muted" } as const;

export default async function MyLabsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("app.labs");
  const [user, labs, devices] = await Promise.all([getCurrentUser(), getMyLabs(), getDevices()]);
  const labAccess = Boolean((user as { labAccess?: boolean } | null)?.labAccess);

  return (
    <>
      <div className="flex flex-col gap-4">
        <SectionHeading level={1} title={t("title")} />
        <p className="max-w-lesson text-muted">{t("lead")}</p>
      </div>

      {/* Доступ к устройству: с доступом — запись внутри работы, без — данные эталонного запуска */}
      <section aria-labelledby="access" className="grid gap-6 rounded border border-line bg-surface p-6 md:grid-cols-aside">
        <div className="flex flex-col gap-2">
          <p className="text-label uppercase text-muted">{t("accessLabel")}</p>
          <h2 id="access" className="font-sans text-base font-semibold text-ink">
            {labAccess ? t("accessYes") : t("accessNo")}
          </h2>
          <p className="text-muted">{labAccess ? t("accessYesText") : t("accessNoText")}</p>
        </div>
        <ul className="flex flex-col gap-2 md:border-l md:border-line md:pl-6">
          {devices.map((d) => (
            <li key={d.name} className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-code text-ink">{d.name}</span>
              <StatusDot tone={DEVICE_TONE[d.status]}>{t(`device.${d.status}`)}</StatusDot>
            </li>
          ))}
        </ul>
      </section>

      {labs.length === 0 ? (
        <EmptyState title={t("emptyTitle")} text={t("emptyText")}>
          <LinkButton href="/disciplines">{t("emptyAction")}</LinkButton>
        </EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-line text-label uppercase text-muted">
                <th scope="col" className="w-12 py-2 pr-4 font-medium">№</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("work")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("lesson")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("deviceCol")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("status")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">F</th>
                <th scope="col" className="py-2 text-right font-medium">
                  <span className="sr-only">{t("action")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {labs.map(({ lab, lesson, discipline, state, submission }) => (
                <tr key={lab.id} className="border-b border-line align-top">
                  <td className="py-4 pr-4 font-mono text-code text-muted">{String(lab.number).padStart(2, "0")}</td>
                  <td className="max-w-90 py-4 pr-4">
                    <p className="font-serif text-h4 font-semibold text-ink">{tr(lab.title, locale)}</p>
                    <p className="text-muted">{tr(lab.goal, locale)}</p>
                  </td>
                  <td className="whitespace-nowrap py-4 pr-4">
                    <Link href={`/disciplines/${discipline.slug}/lessons/${lesson.slug}`} className="text-primary hover:underline">
                      {t("lessonN", { number: lesson.number })}
                    </Link>
                  </td>
                  <td className="py-4 pr-4 font-mono text-code">{lab.requiresDevice ? lab.device : t("simulatorOnly")}</td>
                  <td className="whitespace-nowrap py-4 pr-4">
                    <LabStatus state={state} />
                  </td>
                  <td className="py-4 pr-4 font-mono text-code">{submission?.fidelity?.toFixed(2) ?? "—"}</td>
                  <td className="whitespace-nowrap py-4 text-right">
                    <Link
                      href={`/labs/${lab.id}/${submission?.step ?? 1}`}
                      className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                    >
                      {t(`act.${state}`)} <ArrowRight aria-hidden="true" size={14} strokeWidth={1.5} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="max-w-lesson border-l-2 border-primary pl-4 text-muted">{t("method")}</p>
    </>
  );
}
