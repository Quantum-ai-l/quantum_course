/** Адрес API без суффикса /api/v1: cover_url приходит как «/api/v1/files/{id}», браузеру нужен полный. */
const API_ORIGIN = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1").replace(/\/api\/v1\/?$/, "");

/** Сетка 24 px линиями 1 px цвета line — фоном, без id (заглушек на странице много). */
const GRID =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24'%3E%3Cpath d='M24 .5H.5V24' fill='none' stroke='%23D5DBE5'/%3E%3C/svg%3E\")";

type Props = {
  code: string;
  coverUrl?: string | null;
  /** атрибут sizes для srcset */
  sizes: string;
  className?: string;
  /** плашка с кодом курса в левом верхнем углу (только при наличии обложки) */
  codeBadge?: boolean;
};

/** Обложка курса 16:9 (ТЗ фронтенда, 5.0г): картинка с копиями 320/800/1600 или заглушка с сеткой и кодом. */
export function CourseCover({ code, coverUrl, sizes, className = "", codeBadge = false }: Props) {
  if (!coverUrl) {
    return (
      <div
        className={`relative flex aspect-video items-center justify-center overflow-hidden bg-surface ${className}`}
        style={{ containerType: "inline-size" }}
      >
        <div aria-hidden="true" className="absolute inset-0" style={{ backgroundImage: GRID }} />
        {/* размер кода — от ширины обложки: и в миниатюре 128 px, и в шапке курса */}
        <span className="relative whitespace-nowrap font-mono leading-none text-muted" style={{ fontSize: "clamp(12px, 9cqw, 40px)" }}>
          {code}
        </span>
      </div>
    );
  }

  const base = `${API_ORIGIN}${coverUrl}`;
  return (
    <div className={`relative aspect-video overflow-hidden bg-surface ${className}`}>
      {/* Файлы отдаёт API, next/image не нужен: копии по ширине готовит бэкенд */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`${base}?w=800`}
        srcSet={`${base}?w=320 320w, ${base}?w=800 800w, ${base}?w=1600 1600w`}
        sizes={sizes}
        alt=""
        loading="lazy"
        className="h-full w-full object-cover"
      />
      {codeBadge && (
        <span className="absolute left-2 top-2 rounded border border-line bg-white px-2 py-1 font-mono text-code text-ink">{code}</span>
      )}
    </div>
  );
}
