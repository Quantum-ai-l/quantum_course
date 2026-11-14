import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";

// Все адреса Better Auth: /api/auth/sign-in/email, /api/auth/jwks, /api/auth/token …
export const { GET, POST } = toNextJsHandler(auth);
