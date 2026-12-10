"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ImageCropDialog } from "@/components/ui/ImageCropDialog";
import { CROP_PRESETS, IMAGE_TYPES, type CropKind } from "@/lib/image-crop";

/**
 * Кнопка «Загрузить / Заменить»: выбор файла, проверка типа и размера, окно вырезки.
 * onUpload получает готовую вырезку; ошибка из него показывается в окне вырезки.
 */
export function ImageUploadButton({
  kind,
  label,
  code,
  disabled,
  onUpload,
}: {
  kind: CropKind;
  label: string;
  code?: string;
  disabled?: boolean;
  onUpload: (blob: Blob) => Promise<void>;
}) {
  const t = useTranslations("imageCrop");
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { maxMb } = CROP_PRESETS[kind];

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={IMAGE_TYPES.join(",")}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = ""; // тот же файл можно выбрать снова
          if (!f) return;
          if (!IMAGE_TYPES.includes(f.type)) setError(t("error.FILE_TYPE_NOT_ALLOWED"));
          else if (f.size > maxMb * 1024 * 1024) setError(t("error.FILE_TOO_LARGE", { mb: maxMb }));
          else {
            setError(null);
            setFile(f);
          }
        }}
      />
      <Button variant="secondary" disabled={disabled} onClick={() => input.current?.click()}>
        {label}
      </Button>
      {error && (
        <p role="alert" className="basis-full text-code text-danger">
          {error}
        </p>
      )}
      {file && (
        <ImageCropDialog
          kind={kind}
          file={file}
          code={code}
          onClose={() => setFile(null)}
          onSave={async (blob) => {
            await onUpload(blob);
            setFile(null);
          }}
        />
      )}
    </>
  );
}
