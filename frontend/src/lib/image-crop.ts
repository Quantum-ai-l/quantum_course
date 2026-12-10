/** Вырезка картинки для обложки курса и аватара (ТЗ фронтенда, 5.7, ImageCropDialog). */
export type CropKind = "cover" | "avatar";
export type CropArea = { x: number; y: number; width: number; height: number };
/** ok — достаточно; blurry — меньше рекомендуемого, но загрузить можно; tooSmall — загрузить нельзя */
export type CropQuality = "ok" | "blurry" | "tooSmall";

type Preset = {
  aspect: number;
  /** наименьшая область, при которой картинка не будет нечёткой */
  recommended: { w: number; h: number };
  /** наименьшая область, которую принимает сервер */
  min: { w: number; h: number };
  /** наибольший размер вырезки, px */
  max: { w: number; h: number };
  /** предел размера исходного файла, МБ */
  maxMb: number;
};

export const CROP_PRESETS: Record<CropKind, Preset> = {
  cover: { aspect: 16 / 9, recommended: { w: 1280, h: 720 }, min: { w: 640, h: 360 }, max: { w: 1600, h: 900 }, maxMb: 10 },
  avatar: { aspect: 1, recommended: { w: 400, h: 400 }, min: { w: 128, h: 128 }, max: { w: 512, h: 512 }, maxMb: 5 },
};

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Оценка выбранной области (в пикселях исходной картинки). */
export function checkCropSize(kind: CropKind, width: number, height: number): CropQuality {
  const p = CROP_PRESETS[kind];
  // 1 px запаса на округление границ рамки
  if (width < p.min.w - 1 || height < p.min.h - 1) return "tooSmall";
  if (width < p.recommended.w - 1 || height < p.recommended.h - 1) return "blurry";
  return "ok";
}

/** Размер готовой вырезки: без увеличения, не больше предела. */
export function outputSize(kind: CropKind, width: number, height: number): { width: number; height: number } {
  const { max } = CROP_PRESETS[kind];
  const k = Math.min(1, max.w / width, max.h / height);
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Рисует область картинки в canvas и отдаёт WebP, а если браузер его не умеет — JPEG. */
export async function cropToBlob(image: HTMLImageElement, area: CropArea, kind: CropKind): Promise<Blob> {
  const size = outputSize(kind, area.width, area.height);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("CANVAS_UNAVAILABLE");
  // белая подложка: у PNG с прозрачностью в JPEG иначе будет чёрный фон
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, size.width, size.height);
  const webp = await canvasBlob(canvas, "image/webp", 0.9);
  if (webp && webp.type === "image/webp") return webp;
  const jpeg = await canvasBlob(canvas, "image/jpeg", 0.9);
  if (!jpeg) throw new Error("CANVAS_UNAVAILABLE");
  return jpeg;
}
