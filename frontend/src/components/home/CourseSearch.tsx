import { Search } from "lucide-react";
import { getTranslations } from "next-intl/server";

const LANGS = ["kk", "ru", "en"] as const;
const LEVELS = ["beginner", "intermediate", "advanced"] as const;

export type SearchValues = { q: string; lang: string; level: string; spinq: boolean };

const labelClass = "text-label uppercase text-muted";
const selectClass = "h-11 w-full rounded border border-line bg-white px-4 focus:border-primary";

/** Поиск курсов: обычная форма GET на главную, после отправки страница уходит к #courses. */
export async function CourseSearch({ values }: { values: SearchValues }) {
  const t = await getTranslations("home");
  const langName = await getTranslations("languages");

  return (
    <section className="mx-auto max-w-page px-4 pt-6 xl:px-0">
      <div>
        <form
          role="search"
          action="#courses"
          method="get"
          className="flex flex-col gap-4 rounded bg-surface p-4 md:flex-row md:flex-wrap md:items-end"
        >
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
            className="inline-flex h-11 items-center justify-center rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover md:w-auto"
          >
            {t("searchSubmit")}
          </button>
        </form>
      </div>
    </section>
  );
}
