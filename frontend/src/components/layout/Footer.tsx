import { useTranslations } from "next-intl";

export function Footer() {
  const t = useTranslations("footer");

  return (
    <footer className="bg-ink text-white">
      <div className="mx-auto flex max-w-page flex-col gap-2 px-4 py-12 lg:px-0">
        <p className="font-serif text-h4">DigitAlem Quantum</p>
        <p className="text-label uppercase opacity-80">{t("rights")}</p>
      </div>
    </footer>
  );
}
