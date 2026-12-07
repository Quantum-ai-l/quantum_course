import { headers } from "next/headers";
import { auth } from "./auth";

/** Текущий пользователь в серверных компонентах; null — гость (раздел уже защищён middleware). */
export async function getCurrentUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user ?? null;
}
