"use client";

import { ArrowLeft, Save, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { Link, useRouter } from "@/i18n/routing";
import { courseApi, type TaskDoc, type Texts } from "@/lib/admin/courseApi";
import { ApiError } from "@/lib/api";
import { useApiErrorText } from "@/lib/use-api-error";
import { QuizEditor, quizInvalid, quizMissing, type QuizDraftQuestion } from "./QuizEditor";
import { AdminHeader, ConfirmDialog, Field, LangTabs, type Lang } from "./ui";

/**
 * Контрольное задание модуля (ТЗ фронтенда, 5.7): название на трёх языках и вопросы —
 * тот же редактор, что у теста занятия. Задание модуля всегда контрольное (порог 60%).
 */
export function TaskEditor({ id }: { id: string }) {
  const t = useTranslations("admin.task");
  const tc = useTranslations("admin.course");
  const errorText = useApiErrorText();
  const router = useRouter();
  const [saved, setSaved] = useState<TaskDoc | null>(null);
  const [titles, setTitles] = useState<Texts | null>(null);
  const [questions, setQuestions] = useState<QuizDraftQuestion[]>([]);
  const [lang, setLang] = useState<Lang>("ru");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const apply = (doc: TaskDoc) => {
    setSaved(doc);
    setTitles({ ...doc.titles });
    setQuestions(doc.questions);
  };

  useEffect(() => {
    courseApi
      .getTask(id)
      .then(apply)
      .catch((e: unknown) => setLoadError(e instanceof ApiError ? e.code : "NETWORK_ERROR"));
  }, [id]);

  if (loadError) return <p className="p-12 text-danger">{t("loadError", { code: loadError })}</p>;
  if (!saved || !titles) return <p className="p-12 text-muted">{t("loading")}</p>;

  const courseHref = saved.module ? `/admin/disciplines/${saved.module.discipline_id}` : "/admin/disciplines";
  const dirty = JSON.stringify({ titles, questions }) !== JSON.stringify({ titles: saved.titles, questions: saved.questions });
  const missing = (["kk", "ru", "en"] as const).filter((l) => !titles[l].trim() || quizMissing(questions).includes(l));

  const save = async () => {
    setShowErrors(true);
    setNotice(null);
    if (!titles.ru.trim() || quizInvalid(questions)) {
      setNotice({ kind: "error", text: errorText(new ApiError(422, "QUIZ_INVALID")) });
      return;
    }
    setBusy(true);
    try {
      apply(await courseApi.putTask(id, { titles, pass_ratio: saved.pass_ratio, questions }));
      setShowErrors(false);
      setNotice({ kind: "success", text: t("saved") });
    } catch (e) {
      setNotice({ kind: "error", text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <AdminHeader label={t("label", { n: saved.module?.number ?? "" })} title={titles.ru || tc("untitled")}>
        <Link href={courseHref} className="inline-flex h-11 items-center gap-2 text-primary hover:underline">
          <ArrowLeft aria-hidden="true" size={16} strokeWidth={1.5} /> {t("back")}
        </Link>
      </AdminHeader>

      <div className="flex max-w-lesson flex-col gap-6 px-6 py-6 md:px-12" aria-busy={busy || undefined}>
        {notice && <Notice kind={notice.kind}>{notice.text}</Notice>}
        <LangTabs value={lang} onChange={setLang} missing={missing} />
        <Field
          label={t("title")}
          value={titles[lang]}
          onChange={(v) => setTitles({ ...titles, [lang]: v })}
          placeholder={lang !== "ru" ? titles.ru : undefined}
          error={showErrors && lang === "ru" && !titles.ru.trim() ? t("needRuTitle") : undefined}
        />
        <p className="text-code text-muted">{tc("tasksHint")}</p>
        <QuizEditor questions={questions} lang={lang} showErrors={showErrors} onChange={setQuestions} />
        <div className="flex flex-wrap gap-4 border-t border-line pt-6">
          <Button onClick={() => void save()} loading={busy} disabled={!dirty}>
            <Save aria-hidden="true" size={16} strokeWidth={1.5} /> {t("save")}
          </Button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
            className="inline-flex h-11 items-center gap-2 rounded border border-line px-4 text-danger hover:border-danger"
          >
            <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} /> {t("delete")}
          </button>
        </div>
      </div>

      {confirmDelete && (
        <ConfirmDialog
          title={t("deleteTitle")}
          text={t("deleteText")}
          confirm={t("delete")}
          danger
          onConfirm={async () => {
            setConfirmDelete(false);
            setBusy(true);
            try {
              await courseApi.deleteTask(id);
              router.push(courseHref);
            } catch (e) {
              setNotice({ kind: "error", text: errorText(e) });
              setBusy(false);
            }
          }}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </>
  );
}
