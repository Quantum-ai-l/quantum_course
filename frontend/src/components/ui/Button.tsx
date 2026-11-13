import type { ButtonHTMLAttributes } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary";
  loading?: boolean;
  full?: boolean;
};

/** Кнопка 44 px: основная — синяя заливка, вторичная — контур чернилами (ТЗ, 4.1). */
export function Button({
  variant = "primary",
  loading = false,
  full = false,
  disabled,
  className = "",
  children,
  ...rest
}: Props) {
  const base =
    "inline-flex h-11 items-center justify-center gap-2 rounded px-6 font-medium transition-colors " +
    "disabled:cursor-not-allowed disabled:opacity-60";
  const look =
    variant === "primary"
      ? "bg-primary text-white hover:bg-primary-hover"
      : "border border-ink bg-white text-ink hover:bg-surface";
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${base} ${look} ${full ? "w-full" : ""} ${className}`}
    >
      {children}
    </button>
  );
}
