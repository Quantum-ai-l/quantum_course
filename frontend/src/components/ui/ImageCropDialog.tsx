"use client";

import { AlertTriangle, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import Cropper from "react-easy-crop";
import { Button } from "@/components/ui/Button";
import { ApiError } from "@/lib/api";
import { checkCropSize, CROP_PRESETS, cropToBlob, type CropArea, type CropKind } from "@/lib/image-crop";

const ZOOM_MIN = 1;
const ZOOM_MAX = 5;
const ZOOM_STEP = 0.1;
const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));

/** Показывает область картинки (в процентах от её размера) в рамке нужной пропорции. */
function AreaPreview({ src, area, className = "", style }: { src: string; area: CropArea; className?: string; style?: React.CSSProperties }) {
  return (
    <div className={`relative aspect-video overflow-hidden bg-surface ${className}`} style={style}>
      {area.width > 0 && area.height > 0 && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          draggable={false}
          className="absolute max-w-none"
          style={{ width: `${10000 / area.width}%`, left: `${(-area.x / area.width) * 100}%`, top: `${(-area.y / area.height) * 100}%` }}
        />
      )}
    </div>
  );
}

/** Макет карточки каталога и миниатюра главной — как выйдет обложка. Самодостаточный, не использует CourseCard. */
function CoverPreviews({ src, area, code }: { src: string; area: CropArea; code: string }) {
  const t = useTranslations("imageCrop");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <p className="text-label uppercase text-muted">{t("previewCard")}</p>
        <div className="flex flex-col gap-2 rounded border border-line p-2" aria-hidden="true">
          <div className="relative">
            <AreaPreview src={src} area={area} className="rounded-sm" />
            <span className="absolute left-2 top-2 rounded border border-line bg-white px-2 font-mono text-label text-ink">{code}</span>
          </div>
          <span className="h-2 w-3/4 bg-line" />
          <span className="h-2 w-1/2 bg-line" />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-label uppercase text-muted">{t("previewThumb")}</p>
        <AreaPreview src={src} area={area} className="rounded-sm border border-line" style={{ width: 128 }} />
      </div>
    </div>
  );
}

/**
 * Окно вырезки картинки (ТЗ фронтенда, 5.7): обложка курса 16:9 или аватар 1:1 с круглой маской.
 * Вырезанная область уходит в onSave как WebP (или JPEG); ошибка из onSave показывается в окне.
 */
export function ImageCropDialog({
  kind,
  file,
  code = "QC 101",
  onSave,
  onClose,
}: {
  kind: CropKind;
  file: File;
  /** код курса для плашки в макете карточки (только обложка) */
  code?: string;
  onSave: (blob: Blob) => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations("imageCrop");
  const preset = CROP_PRESETS[kind];
  const ref = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [percent, setPercent] = useState<CropArea>({ x: 0, y: 0, width: 0, height: 0 });
  const [pixels, setPixels] = useState<CropArea | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // адрес для показа выбранного файла; проверяем, что браузер вообще умеет его открыть
  useEffect(() => {
    let alive = true;
    const url = URL.createObjectURL(file);
    const probe = new Image();
    // ошибка после очистки — это отозванный адрес (StrictMode запускает эффект дважды), не битый файл
    probe.onerror = () => alive && setLoadFailed(true);
    probe.src = url;
    setLoadFailed(false);
    setSrc(url);
    return () => {
      alive = false;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  // Esc закрывает (пока идёт сохранение — нет), Tab не выходит из окна
  const busyRef = useRef(false);
  busyRef.current = saving;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('[tabindex="0"], input, button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busyRef.current) onClose();
      if (e.key !== "Tab" || !ref.current) return;
      const items = [...ref.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [tabindex="0"]')];
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [onClose]);

  const quality = pixels ? checkCropSize(kind, Math.round(pixels.width), Math.round(pixels.height)) : null;
  const canSave = !!src && !!pixels && quality !== "tooSmall" && !saving && !loadFailed;

  const save = async () => {
    if (!src || !pixels) return;
    setSaving(true);
    setError(null);
    try {
      const image = new Image();
      image.src = src;
      await image.decode();
      const blob = await cropToBlob(image, pixels, kind);
      await onSave(blob);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : e instanceof Error && e.message === "CANVAS_UNAVAILABLE" ? "IMAGE_INVALID" : "UNKNOWN";
      setError(t.has(`error.${code}`) ? t(`error.${code}`, { mb: preset.maxMb }) : t("error.UNKNOWN"));
      setSaving(false);
    }
  };

  // с клавиатуры: стрелки двигают рамку (это умеет сам Cropper), «+» и «−» меняют масштаб
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "+" || e.key === "=") setZoom((z) => clampZoom(z + ZOOM_STEP));
    else if (e.key === "-" || e.key === "_") setZoom((z) => clampZoom(z - ZOOM_STEP));
  };

  const isCover = kind === "cover";
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center overflow-y-auto bg-ink/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && !saving && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="image-crop-title"
        aria-describedby="image-crop-hint"
        className={`relative my-auto flex w-full flex-col gap-4 rounded border border-line bg-white p-6 ${isCover ? "max-w-240" : "max-w-120"}`}
      >
        <h2 id="image-crop-title" className="pr-11 font-serif text-h4 font-semibold text-ink">
          {t(`title.${kind}`)}
        </h2>
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          aria-label={t("close")}
          className="absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center text-muted hover:text-ink disabled:opacity-40"
        >
          <X aria-hidden="true" size={18} strokeWidth={1.5} />
        </button>

        <div className={isCover ? "grid gap-6 md:grid-cols-[minmax(0,1fr)_240px]" : ""}>
          <div className="flex min-w-0 flex-col gap-4">
            <div role="group" onKeyDown={onKeyDown} className="relative h-90 overflow-hidden rounded border border-line bg-ink" aria-label={t("cropperLabel")}>
              {src && !loadFailed && (
                <Cropper
                  image={src}
                  crop={crop}
                  zoom={zoom}
                  minZoom={ZOOM_MIN}
                  maxZoom={ZOOM_MAX}
                  aspect={preset.aspect}
                  cropShape={isCover ? "rect" : "round"}
                  showGrid={false}
                  keyboardStep={10}
                  onCropChange={setCrop}
                  onZoomChange={(z) => setZoom(clampZoom(z))}
                  onCropAreaChange={(areaPercent, areaPixels) => {
                    setPercent(areaPercent);
                    setPixels(areaPixels);
                  }}
                />
              )}
              {loadFailed && <p className="p-6 text-white">{t("loadError")}</p>}
            </div>

            <label className="flex items-center gap-4 text-label uppercase text-muted">
              {t("zoom")}
              <input
                type="range"
                min={ZOOM_MIN}
                max={ZOOM_MAX}
                step={0.01}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="h-11 flex-1 accent-primary"
              />
            </label>

            <p id="image-crop-hint" className="text-code text-muted">
              {t(`hint.${kind}`)}
            </p>

            {quality === "blurry" && (
              <p role="status" className="flex items-start gap-2 border-l-2 border-ink bg-surface px-4 py-2 text-ink">
                <AlertTriangle aria-hidden="true" size={16} strokeWidth={1.5} className="mt-1 shrink-0" />
                {t("blurry")}
              </p>
            )}
            {quality === "tooSmall" && (
              <p role="alert" className="border-l-2 border-danger bg-surface px-4 py-2 text-text">
                {t(`tooSmall.${kind}`)}
              </p>
            )}
            {error && (
              <p role="alert" className="border-l-2 border-danger bg-surface px-4 py-2 text-text">
                {error}
              </p>
            )}
          </div>

          {isCover && src && <CoverPreviews src={src} area={percent} code={code} />}
        </div>

        <div className="flex justify-end gap-4">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t("cancel")}
          </Button>
          <Button onClick={() => void save()} disabled={!canSave} loading={saving}>
            {saving ? t("saving") : t("save")}
          </Button>
        </div>
      </div>
    </div>
  );
}
