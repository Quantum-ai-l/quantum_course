import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SpinqDevice } from "@/components/illustrations/SpinqDevice";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { getDevicesApi, getSyllabus } from "@/lib/content";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "about" });
  return { title: `${t("title")} · QazQuantum` };
}

const STEPS = ["theory", "circuit", "device", "analysis"] as const;

export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("about");
  const [devices, course] = await Promise.all([getDevicesApi(), getSyllabus("qc101", locale)]);
  const authors = course?.authors ?? [];
  // одинаковые устройства (SpinQ Gemini Mini №1…№7) — одной строкой с количеством
  const models = [
    ...devices
      .reduce((acc, d) => {
        const m = acc.get(d.model);
        if (m) {
          m.count += 1;
          m.used_in = [...new Set([...m.used_in, ...d.used_in])].sort();
        } else acc.set(d.model, { ...d, name: `SpinQ ${d.model}`, count: 1 });
        return acc;
      }, new Map<string, (typeof devices)[number] & { count: number }>())
      .values(),
  ];
  // технология и температура приходят ключами (nmr, room); неизвестное значение — как есть
  const label = (group: "technologyValue" | "temperatureValue", v: string | null | undefined) =>
    !v ? "—" : t.has(`${group}.${v}`) ? t(`${group}.${v}`) : v;

  return (
    <div className="mx-auto flex max-w-page flex-col gap-24 px-4 py-12 xl:px-0">
      <header className="flex flex-col gap-4">
        <SectionHeading level={1} label={t("label")} title={t("title")} />
        <p className="max-w-lesson text-lesson">{t("lead")}</p>
      </header>

      {/* Оборудование */}
      <section aria-labelledby="equipment" className="flex flex-col gap-6">
        <SectionHeading id="equipment" label={t("equipmentLabel")} title={t("equipmentTitle")} />
        <div className="grid gap-12 lg:grid-cols-split">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-line text-label uppercase text-muted">
                  <th scope="col" className="py-2 pr-4 font-medium">{t("device")}</th>
                  <th scope="col" className="py-2 pr-4 font-medium">{t("units")}</th>
                  <th scope="col" className="py-2 pr-4 font-medium">{t("qubits")}</th>
                  <th scope="col" className="py-2 pr-4 font-medium">{t("technology")}</th>
                  <th scope="col" className="py-2 pr-4 font-medium">{t("temperature")}</th>
                  <th scope="col" className="py-2 font-medium">{t("usedIn")}</th>
                </tr>
              </thead>
              <tbody>
                {models.map((d) => (
                  <tr key={d.model} className="border-b border-line align-top">
                    <th scope="row" className="py-4 pr-4 font-mono text-code font-medium text-ink">{d.name}</th>
                    <td className="py-4 pr-4 font-mono">{d.count}</td>
                    <td className="py-4 pr-4">
                      {d.qubits} {d.specs.nuclei && <span className="font-mono text-code text-muted">({d.specs.nuclei})</span>}
                    </td>
                    <td className="py-4 pr-4">{label("technologyValue", d.technology)}</td>
                    <td className="py-4 pr-4">{label("temperatureValue", d.specs.temperature)}</td>
                    <td className="py-4 font-mono text-code">{d.used_in.length ? d.used_in.join(", ") : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-4 border-l-2 border-primary pl-4 text-muted">{t("equipmentNote")}</p>
          </div>
          <figure className="rounded border border-line bg-surface p-6">
            <SpinqDevice title={t("figure")} className="w-full" />
            <figcaption className="mt-4 font-mono text-label text-muted">{t("figure")}</figcaption>
          </figure>
        </div>
      </section>

      {/* Как проходит лабораторная */}
      <section aria-labelledby="flow" className="flex flex-col gap-12">
        <SectionHeading id="flow" label={t("flowLabel")} title={t("flowTitle")} />
        <ol className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s} className={`flex flex-col gap-2 border-t-2 pt-6 ${i === 0 ? "border-primary" : "border-line"}`}>
              <span className="font-mono text-h4 text-primary">0{i + 1}</span>
              <h3 className="text-h4">{t(`step.${s}.title`)}</h3>
              <p className="text-muted">{t(`step.${s}.text`)}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Авторы */}
      <section aria-labelledby="authors" className="flex flex-col gap-6">
        <SectionHeading id="authors" label={t("authorsLabel")} title={t("authorsTitle")} />
        {authors.length === 0 ? (
          <p className="text-muted">{t("authorsEmpty")}</p>
        ) : (
          <ul className="border-t border-line">
            {authors.map((a) => (
              <li key={a.name} className="grid gap-2 border-b border-line py-4 md:grid-cols-index">
                <span className="font-medium text-ink">{a.name}</span>
                <span className="text-muted">{a.role}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Правообладатель и контакты */}
      <section aria-labelledby="owner" className="grid gap-12 rounded border border-line bg-surface p-6 md:grid-cols-2 md:p-12">
        <div className="flex flex-col gap-4">
          <SectionHeading id="owner" label={t("ownerLabel")} title={t("ownerTitle")} />
          <p>{t("ownerText")}</p>
        </div>
        <div className="flex flex-col gap-4 md:border-l md:border-line md:pl-12">
          <SectionHeading label={t("contactsLabel")} title={t("contactsTitle")} />
          <dl className="flex flex-col gap-2">
            <div>
              <dt className="inline font-medium text-ink">{t("organization")}: </dt>
              <dd className="inline">{t("organizationName")}</dd>
            </div>
            <div>
              <dt className="inline font-medium text-ink">{t("email")}: </dt>
              <dd className="inline">
                <a href="mailto:info@digitalem.kz" className="font-mono text-primary hover:underline">
                  info@digitalem.kz
                </a>
              </dd>
            </div>
          </dl>
        </div>
      </section>
    </div>
  );
}
