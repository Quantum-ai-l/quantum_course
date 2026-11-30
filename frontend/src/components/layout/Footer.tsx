import { useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import { Wordmark } from "./Wordmark";

const SECTIONS = [
  { href: "/disciplines", key: "disciplines" },
  { href: "/composer", key: "composer" },
  { href: "/glossary", key: "glossary" },
  { href: "/library", key: "library" },
  { href: "/about", key: "about" },
] as const;

export function Footer() {
  const t = useTranslations("footer");
  const nav = useTranslations("nav");

  return (
    <footer className="bg-ink text-white">
      <div className="mx-auto grid max-w-page gap-12 px-4 py-12 md:grid-cols-3 xl:px-0">
        <div className="flex flex-col gap-4">
          <Wordmark inverted />
          <p className="max-w-90 opacity-80">{t("about")}</p>
        </div>
        <nav aria-label={t("sections")} className="flex flex-col gap-2">
          <p className="text-label uppercase opacity-80">{t("sections")}</p>
          {SECTIONS.map(({ href, key }) => (
            <Link key={key} href={href} className="text-white hover:underline">
              {nav(key)}
            </Link>
          ))}
        </nav>
        <div className="flex flex-col gap-2">
          <p className="text-label uppercase opacity-80">{t("contacts")}</p>
          <p>{t("owner")}</p>
          <a href="mailto:info@digitalem.kz" className="font-mono text-white hover:underline">
            info@digitalem.kz
          </a>
        </div>
      </div>
    </footer>
  );
}
