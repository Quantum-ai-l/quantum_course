import { useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import { LanguageSwitch } from "@/components/layout/LanguageSwitch";

/** Тонкий рисунок трёхкубитной схемы (H, CNOT, CNOT, измерения) белыми линиями. */
function CircuitArt() {
  const wires = [0, 1, 2];
  return (
    <svg viewBox="0 0 480 200" className="w-full max-w-120" aria-hidden="true">
      <g stroke="#FFFFFF" strokeWidth="1.5" fill="none" opacity="0.85">
        {wires.map((w) => (
          <line key={w} x1="40" y1={40 + w * 60} x2="440" y2={40 + w * 60} />
        ))}
        <rect x="90" y="22" width="36" height="36" />
        <line x1="200" y1="40" x2="200" y2="112" />
        <circle cx="200" cy="40" r="5" fill="#FFFFFF" />
        <circle cx="200" cy="100" r="12" />
        <line x1="290" y1="100" x2="290" y2="172" />
        <circle cx="290" cy="100" r="5" fill="#FFFFFF" />
        <circle cx="290" cy="160" r="12" />
        {wires.map((w) => (
          <g key={w}>
            <rect x="370" y={22 + w * 60} width="36" height="36" />
            <path d={`M378 ${48 + w * 60} A 10 10 0 0 1 398 ${48 + w * 60}`} />
            <line x1="388" y1={48 + w * 60} x2="398" y2={32 + w * 60} />
          </g>
        ))}
      </g>
      <g fill="#FFFFFF" fontFamily="var(--font-mono)" fontSize="14">
        <text x="101" y="46">H</text>
        {wires.map((w) => (
          <text key={w} x="0" y={45 + w * 60} opacity="0.7">
            q{w}
          </text>
        ))}
      </g>
    </svg>
  );
}

/** AuthLayout: две половины по 720 px, без шапки (ТЗ фронтенда, раздел 3). */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations("auth");
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="hidden flex-col justify-between bg-ink p-15 text-white lg:flex">
        <Link href="/" className="font-serif text-h4 text-white">
          DigitAlem Quantum
        </Link>
        <div className="flex flex-col gap-12">
          <p className="max-w-lesson font-serif text-h2 text-white">{t("tagline")}</p>
          <CircuitArt />
        </div>
        <p className="text-label uppercase opacity-80">{t("footnote")}</p>
      </aside>
      <main id="content" className="flex flex-col bg-white">
        <div className="flex items-center justify-between px-6 py-4 lg:justify-end">
          <Link href="/" className="font-serif text-h4 text-ink lg:hidden">
            DigitAlem Quantum
          </Link>
          <LanguageSwitch />
        </div>
        <div className="flex flex-1 items-center justify-center px-4 pb-24">
          <div className="w-full max-w-90">{children}</div>
        </div>
      </main>
    </div>
  );
}
