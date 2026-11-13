import { useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import { LanguageSwitch } from "./LanguageSwitch";

const NAV = [
  { href: "/disciplines", key: "disciplines" },
  { href: "/labs", key: "labs" },
  { href: "/composer", key: "composer" },
  { href: "/glossary", key: "glossary" },
  { href: "/library", key: "library" },
] as const;

export function Header() {
  const t = useTranslations("nav");

  return (
    <>
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:bg-white focus:p-2"
      >
        {t("skip")}
      </a>
      <header className="h-15 border-b border-line bg-white">
        <div className="mx-auto flex h-full max-w-page items-center justify-between px-4 lg:px-0">
          <Link href="/" className="font-serif text-h4 font-semibold text-ink">
            DigitAlem Quantum
          </Link>
          <nav aria-label={t("main")} className="hidden gap-6 md:flex">
            {NAV.map(({ href, key }) => (
              <Link key={key} href={href} className="text-text hover:text-primary">
                {t(key)}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-4">
            <LanguageSwitch />
            <Link
              href="/login"
              className="inline-flex h-[44px] items-center rounded border border-ink px-4 text-ink"
            >
              {t("login")}
            </Link>
          </div>
        </div>
      </header>
    </>
  );
}
