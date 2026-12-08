import { Search } from "lucide-react";
import { getTranslations } from "next-intl/server";

const LANGS = ["kk", "ru", "en"] as const;
const LEVELS = ["beginner", "intermediate", "advanced"] as const;

export type SearchValues = { q: string; lang: string; level: string; spinq: boolean };

// Кнопка поиска синяя, когда в форме что-то задано (без JS, через :has): текст в поле, флажок SpinQ
// или выбранный не первый пункт в любом из списков. Вложенный :has недопустим, поэтому смотрим на option.
const SUBMIT_ACTIVE =
  "group-has-[:is(input[name=q]:not(:placeholder-shown),input[name=spinq]:checked,option:checked:not(:first-child))]:border-primary group-has-[:is(input[name=q]:not(:placeholder-shown),input[name=spinq]:checked,option:checked:not(:first-child))]:bg-primary group-has-[:is(input[name=q]:not(:placeholder-shown),input[name=spinq]:checked,option:checked:not(:first-child))]:text-white group-has-[:is(input[name=q]:not(:placeholder-shown),input[name=spinq]:checked,option:checked:not(:first-child))]:hover:bg-primary-hover";

const labelClass = "text-label uppercase text-muted";
const selectClass = "h-11 w-full rounded border border-line bg-white px-4 focus:border-primary";

/**
 * Поиск курсов: обычная форма GET. На главной action="#courses" (страница уходит к блоку курсов),
 * в каталоге action="/disciplines" и скрытое поле direction сохраняет выбранную вкладку.
 */
export async function CourseSearch({
  values,
  action = "#courses",
  direction,
}: {
  values: SearchValues;
  action?: string;
  direction?: string;
}) {
  const t = await getTranslations("home");
  const langName = await getTranslations("languages");

  return (
    <section className="mx-auto max-w-page px-4 pt-6 xl:px-0">
      <div>
        <form
          role="search"
          action={action}
          method="get"
          className="group flex flex-col gap-4 rounded bg-surface p-4 md:flex-row md:flex-wrap md:items-end"
        >
          {direction && <input type="hidden" name="direction" value={direction} />}
          <label className="flex min-w-0 flex-col gap-1 md:flex-1 md:basis-80">
            <span className={labelClass}>{t("searchLabel")}</span>
            <span className="relative">
              <Search aria-hidden="true" size={16} strokeWidth={1.5} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="search"
                name="q"
                defaultValue={values.q}
                placeholder={t("searchPlaceholder")}
                className="h-11 w-full rounded border border-line bg-white pl-12 pr-4 focus:border-primary"
              />
            </span>
          </label>
          <label className="flex flex-col gap-1 md:w-48">
            <span className={labelClass}>{t("language")}</span>
            <select name="lang" defaultValue={values.lang} className={selectClass}>
              <option value="">{t("anyLanguage")}</option>
              {LANGS.map((l) => (
                <option key={l} value={l}>
                  {langName(l)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 md:w-48">
            <span className={labelClass}>{t("levelLabel")}</span>
            <select name="level" defaultValue={values.level} className={selectClass}>
              <option value="">{t("anyLevel")}</option>
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {t(`level.${l}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex h-11 items-center gap-2">
            <input type="checkbox" name="spinq" value="1" defaultChecked={values.spinq} className="h-4 w-4 accent-primary" />
            <span>{t("spinq")}</span>
          </label>
          <button
            type="submit"
            className={`inline-flex h-11 items-center justify-center rounded border border-ink bg-white px-6 font-medium text-ink hover:bg-surface md:w-auto ${SUBMIT_ACTIVE}`}
          >
            {t("searchSubmit")}
          </button>
        </form>
      </div>
    </section>
  );
}
