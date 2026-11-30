import type { ComponentProps } from "react";
import { Link } from "@/i18n/routing";

type Props = ComponentProps<typeof Link> & { variant?: "primary" | "secondary" };

/** Ссылка в виде кнопки 44 px — для переходов, где нет действия на странице. */
export function LinkButton({ variant = "primary", className = "", ...rest }: Props) {
  const look =
    variant === "primary"
      ? "bg-primary text-white hover:bg-primary-hover"
      : "border border-ink bg-white text-ink hover:bg-surface";
  return (
    <Link
      {...rest}
      className={`inline-flex h-11 items-center justify-center gap-2 rounded px-6 font-medium transition-colors ${look} ${className}`}
    />
  );
}
