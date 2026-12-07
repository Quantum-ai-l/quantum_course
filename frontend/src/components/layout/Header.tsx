import { useTranslations } from "next-intl";
import { LanguageSwitch } from "./LanguageSwitch";
import { MainNav, MobileNav } from "./MainNav";
import { UserMenu } from "./UserMenu";
import { Wordmark } from "./Wordmark";

export function Header({ wide = false }: { wide?: boolean }) {
  const t = useTranslations("nav");

  return (
    <>
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-10 focus:bg-white focus:p-2"
      >
        {t("skip")}
      </a>
      <header className="sticky top-0 z-10 h-15 border-b border-line bg-white">
        <div
          className={`mx-auto flex h-full items-center justify-between gap-6 px-4 ${
            wide ? "md:px-6" : "max-w-page xl:px-0"
          }`}
        >
          <div className="flex h-full min-w-0 items-center gap-4 xl:gap-12">
            <MobileNav />
            <Wordmark />
            <MainNav />
          </div>
          <div className="flex shrink-0 items-center gap-4">
            <LanguageSwitch />
            <UserMenu />
          </div>
        </div>
      </header>
    </>
  );
}
