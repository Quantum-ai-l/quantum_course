import type { Metadata } from "next";
import { AppNav } from "@/components/layout/AppNav";
import { Header } from "@/components/layout/Header";

// Закрытые разделы не индексируются (ТЗ фронтенда, 9)
export const metadata: Metadata = { robots: { index: false, follow: false } };

/** AppLayout: шапка 60 px, левая навигация 240 px, контент 1200 px; без футера (ТЗ фронтенда, 3). */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header wide />
      <div className="flex flex-1 flex-col lg:flex-row">
        <AppNav />
        <main id="content" className="min-w-0 flex-1">
          <div className="mx-auto flex max-w-page flex-col gap-12 px-4 py-12 md:px-15">{children}</div>
        </main>
      </div>
    </>
  );
}
