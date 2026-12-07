"use client";

import { Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { Link, useRouter } from "@/i18n/routing";
import { ApiError } from "@/lib/api";
import { courseApi, type CourseListItem, type CourseStatus } from "@/lib/admin/courseApi";
import { useAdmin } from "./AdminContext";
import { AdminHeader, CourseStatusMark, Field } from "./ui";

/**
 * Список курсов (экран 18) из API: статус, число модулей, занятий и лабораторных; новый курс.
 * Преподаватель (1.7) видит свои курсы, подпись «Создано N из M» и неактивную кнопку при исчерпанном лимите;
 * администратору — колонка «Автор» и фильтр «На проверке».
 */
export function DisciplinesAdmin() {
  const t = useTranslations("admin.disciplines");
  const { me, isTeacher, reviewCount, refresh } = useAdmin();
  const [filter, setFilter] = useState<"all" | "review">("all");
  const locale = useLocale() as "kk" | "ru" | "en";
  const router = useRouter();
  const [courses, setCourses] = useState<CourseListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ code: "", slug: "", title_ru: "" });
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setCourses(null);
    courseApi
      .list(filter === "review" ? ("review" satisfies CourseStatus) : undefined)
      .then((list) => {
        setError(null);
        setCourses(list);
      })
      .catch((e) => setError(e instanceof ApiError ? e.code : "NETWORK_ERROR"));
  }, [filter]);

  const limitReached = me.course_limit !== null && me.courses_created >= me.course_limit;
  const canCreate = me.can_create_courses && !limitReached;
  const whyNot = !me.can_create_courses ? t("noPermission") : limitReached ? t("limitReached", { limit: me.course_limit ?? 0 }) : null;

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const { id } = await courseApi.create({ code: form.code.trim(), slug: form.slug.trim(), title_ru: form.title_ru.trim() });
      void refresh();
      router.push(`/admin/disciplines/${id}`);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.code : "NETWORK_ERROR");
      if (err instanceof ApiError && err.code === "COURSE_LIMIT") void refresh();
      setBusy(false);
    }
  };

  return (
    <>
      <AdminHeader label={t("label")} title={isTeacher ? t("myTitle") : t("title")}>
        <div className="flex flex-col items-end gap-1">
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            aria-expanded={creating}
            disabled={!canCreate}
            aria-describedby={whyNot ? "create-why" : undefined}
            className="inline-flex h-11 items-center gap-2 rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus aria-hidden="true" size={16} /> {t("create")}
          </button>
          {me.can_create_courses && me.course_limit !== null && (
            <p className="text-code text-muted">{t("created", { created: me.courses_created, limit: me.course_limit })}</p>
          )}
          {whyNot && (
            <p id="create-why" className="max-w-90 text-right text-code text-muted">
              {whyNot}
            </p>
          )}
        </div>
      </AdminHeader>
      <div className="flex flex-col gap-6 px-6 py-6 md:px-12">
        {!isTeacher && (
          <div role="tablist" aria-label={t("filter")} className="flex gap-6 border-b border-line">
            {(["all", "review"] as const).map((k) => (
              <button key={k} role="tab" type="button" aria-selected={filter === k} onClick={() => setFilter(k)} className={`-mb-px h-11 border-b-2 ${filter === k ? "border-primary font-medium text-primary" : "border-transparent text-muted hover:text-ink"}`}>
                {k === "review" ? t("filterReview", { count: reviewCount }) : t("filterAll")}
              </button>
            ))}
          </div>
        )}
        {creating && canCreate && (
          <form onSubmit={create} className="grid max-w-240 gap-4 rounded border border-line p-6 md:grid-cols-3">
            <Field label={t("code")} value={form.code} onChange={(v) => setForm({ ...form, code: v })} required maxLength={20} mono placeholder="QC 201" />
            <Field label={t("slug")} value={form.slug} onChange={(v) => setForm({ ...form, slug: v.toLowerCase().replace(/[^a-z0-9-]/g, "") })} required mono placeholder="qc201" />
            <Field label={t("name")} value={form.title_ru} onChange={(v) => setForm({ ...form, title_ru: v })} required hint={t("nameHint")} />
            {formError && (
              <div className="md:col-span-3">
                <Notice kind="error">{formError === "DISCIPLINE_EXISTS" ? t("exists") : formError === "COURSE_LIMIT" ? t("limitExceeded") : t("createError")}</Notice>
              </div>
            )}
            <div className="md:col-span-3">
              <Button type="submit" loading={busy}>{t("createSubmit")}</Button>
            </div>
          </form>
        )}

        {error && <Notice kind="error">{t("loadError", { code: error })}</Notice>}
        {!courses && !error && <p className="text-muted">{t("loading")}</p>}
        {courses && courses.length === 0 && <p className="text-muted">{isTeacher ? t("emptyMine") : filter === "review" ? t("emptyReview") : t("empty")}</p>}
        {courses && courses.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-line text-label uppercase text-muted">
                  <th scope="col" className="py-2 pr-4 font-medium">{t("code")}</th>
                  <th scope="col" className="py-2 pr-4 font-medium">{t("name")}</th>
                  {!isTeacher && <th scope="col" className="py-2 pr-4 font-medium">{t("owner")}</th>}
                  <th scope="col" className="py-2 pr-4 font-medium">{t("modules")}</th>
                  <th scope="col" className="py-2 pr-4 font-medium">{t("lessons")}</th>
                  {!isTeacher && <th scope="col" className="py-2 pr-4 font-medium">{t("labs")}</th>}
                  <th scope="col" className="py-2 font-medium">{t("status")}</th>
                </tr>
              </thead>
              <tbody>
                {courses.map((c) => (
                  <tr key={c.id} className="border-b border-line">
                    <td className="py-4 pr-4 font-mono text-code text-primary">{c.code}</td>
                    <th scope="row" className="py-4 pr-4 font-medium">
                      <Link href={`/admin/disciplines/${c.id}`} className="text-ink hover:text-primary">
                        {c.titles[locale] || c.titles.ru}
                      </Link>
                    </th>
                    {!isTeacher && <td className="py-4 pr-4 text-code">{c.owner || "—"}</td>}
                    <td className="py-4 pr-4 font-mono text-code">{c.modules}</td>
                    <td className="py-4 pr-4 font-mono text-code">{c.lessons}</td>
                    {!isTeacher && <td className="py-4 pr-4 font-mono text-code">{c.labs}</td>}
                    <td className="py-4">
                      <CourseStatusMark status={c.list_status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
