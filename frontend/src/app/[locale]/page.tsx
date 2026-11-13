import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";

export default function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  const t = useTranslations("home");

  return (
    <section className="mx-auto max-w-page px-4 py-24 lg:px-0">
      <p className="text-label uppercase text-muted">{t("label")}</p>
      <h1 className="mt-4 max-w-lesson text-h1">{t("title")}</h1>
      <p className="mt-6 max-w-lesson text-muted">{t("lead")}</p>
      <p className="mt-12 font-mono text-code text-quantum">|ψ⟩ = α|0⟩ + β|1⟩</p>
    </section>
  );
}
