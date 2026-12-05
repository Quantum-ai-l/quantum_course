import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/session";

/** Страницы только для администратора: преподаватель (1.7) видит в админке лишь «Мои курсы». */
export async function requireAdmin() {
  const user = await getCurrentUser();
  if ((user as { role?: string } | null)?.role !== "admin") notFound();
}
