import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

const intl = createMiddleware(routing);

/** Разделы только для вошедших (ТЗ фронтенда, раздел 2). Роль проверяет бэкенд. */
const PROTECTED = ["/dashboard", "/profile", "/labs", "/admin"];

export default function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const match = pathname.match(/^\/(ru|kk|en)(\/.*)?$/);
  const locale = match?.[1] ?? routing.defaultLocale;
  const rest = match ? (match[2] ?? "/") : pathname;

  const isProtected = PROTECTED.some((p) => rest === p || rest.startsWith(`${p}/`));
  // Здесь только наличие cookie сессии: подпись и срок проверяют Better Auth и FastAPI.
  if (isProtected && !getSessionCookie(request)) {
    const url = new URL(`/${locale}/login`, request.url);
    url.searchParams.set("next", rest + search);
    return NextResponse.redirect(url);
  }
  return intl(request);
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
