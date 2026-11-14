/** Разрешаем переход только на внутренние адреса — защита от открытого редиректа. */
export function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}
