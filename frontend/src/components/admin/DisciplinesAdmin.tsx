"use client";

import { Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { Link, useRouter } from "@/i18n/routing";
import { ApiError } from "@/lib/api";
import { courseApi, type CourseListItem } from "@/lib/admin/courseApi";
import { AdminHeader, Field, PublishDot } from "./ui";

/** Список дисциплин (экран 18) из API: статус, число модулей, занятий и лабораторных; новая дисциплина. */
export function DisciplinesAdmin() {
  const t = useTranslations("admin.disciplines");
  const locale = useLocale() as "kk" | "ru" | "en";
  const router = useRouter();
  const [courses, setCourses] = useState<CourseListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ code: "", slug: "", title_ru: "" });
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    courseApi
      .list()
      .then(setCourses)
      .catch((e) => setError(e instanceof ApiError ? e.code : "NETWORK_ERROR"));
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const { id } = await courseApi.create({ code: form.code.trim(), slug: form.slug.trim(), title_ru: form.title_ru.trim() });
      router.push(`/admin/disciplines/${id}`);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.code : "NETWORK_ERROR");
      setBusy(false);
    }
  };

  return (
    <>
      <AdminHeader label={t("label")} title={t("title")}>
        <button type="button" onClick={() => setCreating((v) => !v)} aria-expanded={creating} className="inline-flex h-11 items-center gap-2 rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover">
          <Plus aria-hidden="true" size={16} /> {t("create")}
        </button>
      </AdminHeader>
      <div className="flex flex-col gap-6 px-6 py-6 md:px-12">
        {creating && (
          <form onSubmit={create} className="grid max-w-240 gap-4 rounded border border-line p-6 md:grid-cols-3">
            <Field label={t("code")} value={form.code} onChange={(v) => setForm({ ...form, code: v })} required maxLength={20} mono placeholder="QC 201" />
            <Field label={t("slug")} value={form.slug} onChange={(v) => setForm({ ...form, slug: v.toLowerCase().replace(/[^a-z0-9-]/g, "") })} required mono placeholder="qc201" />
            <Field label={t("name")} value={form.title_ru} onChange={(v) => setForm({ ...form, title_ru: v })} required hint={t("nameHint")} />
            {formError && (
              <div className="md:col-span-3">
                <Notice kind="error">{formError === "DISCIPLINE_EXISTS" ? t("exists") : t("createError")}</Notice>
              </div>
            )}
            <div className="md:col-span-3">
              <Button type="submit" loading={busy}>{t("createSubmit")}</Button>
            </div>
          </form>
        )}

        {error && <Notice kind="error">{t("loadError", { code: error })}</Notice>}
        {!courses && !error && <p className="text-muted">{t("loading")}</p>}
        {courses && (
          <div className="overflow-x-auto">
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
                        {c.titles[locale] || c.titles.ru}
                      </Link>
                    </th>
                    <td className="py-4 pr-4 font-mono text-code">{c.modules}</td>
                    <td className="py-4 pr-4 font-mono text-code">{c.lessons}</td>
                    <td className="py-4 pr-4 font-mono text-code">{c.labs}</td>
                    <td className="py-4">
                      <PublishDot status={c.status === "published" ? "published" : "draft"} />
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
