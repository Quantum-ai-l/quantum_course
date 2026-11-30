import "katex/dist/katex.min.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminNav } from "@/components/admin/AdminNav";
import { Header } from "@/components/layout/Header";
import { getCurrentUser } from "@/lib/session";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Администрирование: middleware пускает только с сессией, здесь — проверка роли;
 * не администратору раздел отдаёт 404 (ТЗ фронтенда, 2). Права всё равно проверяет бэкенд.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if ((user as { role?: string } | null)?.role !== "admin") notFound();
  return (
    <>
      <Header wide />
      <div className="flex flex-1 flex-col lg:flex-row">
        <AdminNav />
        <main id="content" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </>
  );
}
