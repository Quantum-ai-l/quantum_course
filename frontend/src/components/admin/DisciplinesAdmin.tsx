"use client";

import { Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/routing";
import { initialCourses, STORE, type AdminCourse } from "@/lib/admin/courses";
import { useStored } from "@/lib/admin/useStored";
import { AdminHeader, PublishDot } from "./ui";

/** Список дисциплин (экран 18): статус, число модулей и занятий, переход в редактор. */
export function DisciplinesAdmin() {
  const t = useTranslations("admin.disciplines");
  const locale = useLocale() as "kk" | "ru" | "en";
  const router = useRouter();
  const [courses, setCourses] = useStored<AdminCourse[]>(STORE.courses, initialCourses());

  const create = () => {
    const n = courses.length + 1;
    const id = `course-${Date.now().toString(36)}`;
    setCourses((list) => [
      ...list,
      {
        id,
        code: `NEW ${n}`,
        slug: id,
        credits: 5,
        semester: 1,
        status: "draft",
        title: { ru: t("newTitle"), kk: "", en: "" },
        summary: { ru: "", kk: "", en: "" },
        modules: [{ id: `${id}-m1`, number: 1, title: { ru: t("newModule"), kk: "", en: "" } }],
        lessons: [],
        labs: [],
      },
    ]);
    router.push(`/admin/disciplines/${id}`);
  };

  return (
    <>
      <AdminHeader label={t("label")} title={t("title")}>
        <button type="button" onClick={create} className="inline-flex h-11 items-center gap-2 rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover">
          <Plus aria-hidden="true" size={16} /> {t("create")}
        </button>
      </AdminHeader>
      <div className="overflow-x-auto px-6 py-6 md:px-12">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-line text-label uppercase text-muted">
              <th scope="col" className="py-2 pr-4 font-medium">{t("code")}</th>
              <th scope="col" className="py-2 pr-4 font-medium">{t("name")}</th>
              <th scope="col" className="py-2 pr-4 font-medium">{t("modules")}</th>
              <th scope="col" className="py-2 pr-4 font-medium">{t("lessons")}</th>
              <th scope="col" className="py-2 pr-4 font-medium">{t("labs")}</th>
              <th scope="col" className="py-2 font-medium">{t("status")}</th>
            </tr>
          </thead>
          <tbody>
            {courses.map((c) => (
              <tr key={c.id} className="border-b border-line">
                <td className="py-4 pr-4 font-mono text-code text-primary">{c.code}</td>
                <th scope="row" className="py-4 pr-4 font-medium">
                  <Link href={`/admin/disciplines/${c.id}`} className="text-ink hover:text-primary">
                    {c.title[locale] || c.title.ru}
                  </Link>
                </th>
                <td className="py-4 pr-4 font-mono text-code">{c.modules.length}</td>
                <td className="py-4 pr-4 font-mono text-code">{c.lessons.length}</td>
                <td className="py-4 pr-4 font-mono text-code">{c.labs.length}</td>
                <td className="py-4">
                  <PublishDot status={c.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-6 text-code text-muted">{t("localNote")}</p>
      </div>
    </>
  );
}
