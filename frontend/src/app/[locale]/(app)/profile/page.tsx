import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { ProfileSettings } from "@/components/app/ProfileSettings";
import { ProgressLine } from "@/components/ui/ProgressLine";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Link } from "@/i18n/routing";
import { getDashboard } from "@/lib/content";
import { getCurrentUser } from "@/lib/session";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "app.nav" });
  return { title: `${t("profile")} · QazQuantum` };
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export default async function ProfilePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("app.profile");
  const nav = await getTranslations("nav");
  const format = await getFormatter();
  const [user, dash] = await Promise.all([getCurrentUser(), getDashboard(locale)]);
  // отложенные курсы в кабинете не показываются — они в «Моих курсах», списком «Отложенные»
  const courses = (dash?.courses ?? []).filter((c) => c.status !== "dropped");
  if (!user) return null; // раздел защищён middleware; сюда гость не попадает
  const extra = user as typeof user & { role?: string; labAccess?: boolean };

  return (
    <>
      {/* Карточка пользователя: инициалы в квадрате 60 px вместо фотографии */}
      <section className="flex flex-col gap-6 rounded border border-line p-6 md:flex-row md:items-center">
        <span
          aria-hidden="true"
          className="inline-flex h-15 w-15 shrink-0 items-center justify-center rounded border border-ink font-mono text-h4 text-ink"
        >
          {initials(user.name)}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-h3">{user.name}</h1>
          <p className="font-mono text-code text-muted">{user.email}</p>
          <p className="flex flex-wrap gap-x-4 text-label uppercase text-muted">
            <span>
              {t("since")}: {format.dateTime(new Date(user.createdAt), { dateStyle: "long" })}
            </span>
            <span>{extra.labAccess ? t("labAccessYes") : t("labAccessNo")}</span>
            {extra.role === "admin" && <span className="text-primary">{nav("admin")}</span>}
          </p>
        </div>
      </section>

      {/* Курсы */}
      <section aria-labelledby="courses" className="flex flex-col gap-6">
        <SectionHeading id="courses" title={t("coursesTitle")} />
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-line text-label uppercase text-muted">
                <th scope="col" className="py-2 pr-4 font-medium">{t("course")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("progress")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("avgQuiz")}</th>
                <th scope="col" className="py-2 font-medium">{t("labs")}</th>
              </tr>
            </thead>
            <tbody>
              {courses.map((c) => (
                <tr key={c.discipline.slug} className="border-b border-line align-middle">
                  <th scope="row" className="py-4 pr-4 font-normal">
                    <Link href={`/disciplines/${c.discipline.slug}`} className="flex flex-col hover:text-primary">
                      <span className="font-mono text-label text-primary">{c.discipline.code}</span>
                      <span className="font-medium text-ink">{c.discipline.title}</span>
                    </Link>
                  </th>
                  <td className="py-4 pr-4">
                    <div className="flex min-w-60 items-center gap-4">
                      <ProgressLine value={c.total ? c.done / c.total : 0} label={t("progress")} />
                      <span className="font-mono text-code">{c.total ? Math.round((c.done / c.total) * 100) : 0}%</span>
                    </div>
                  </td>
                  <td className="py-4 pr-4 font-mono text-code">
                    {c.quiz_avg === null ? "—" : `${Math.round(c.quiz_avg * 100)}%`}
                  </td>
                  <td className="py-4 font-mono text-code">
                    {t("labsOf", { done: c.labs_accepted, total: c.labs_total })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Настройки */}
      <section aria-labelledby="settings" className="flex flex-col gap-6">
        <SectionHeading id="settings" title={t("settingsTitle")} />
        <ProfileSettings initialName={user.name} />
      </section>
    </>
  );
}
