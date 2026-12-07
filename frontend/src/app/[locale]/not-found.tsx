import { useTranslations } from "next-intl";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { LinkButton } from "@/components/ui/LinkButton";

export default function NotFound() {
  const t = useTranslations("notFound");
  return (
    <>
      <Header />
      <main id="content" className="mx-auto flex w-full max-w-page flex-1 flex-col items-start gap-6 px-4 py-24 xl:px-0">
        <p className="font-mono text-h1 text-quantum">404</p>
        <h1 className="text-h2">{t("title")}</h1>
        <p className="max-w-lesson text-muted">{t("text")}</p>
        <div className="flex flex-wrap gap-4">
          <LinkButton href="/">{t("home")}</LinkButton>
          <LinkButton href="/disciplines" variant="secondary">
            {t("catalog")}
          </LinkButton>
        </div>
      </main>
      <Footer />
    </>
  );
}
