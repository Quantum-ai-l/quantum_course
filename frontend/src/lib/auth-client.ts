"use client";

import { inferAdditionalFields, jwtClient, magicLinkClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { auth } from "./auth";

/** Клиент Better Auth: тот же сайт, адреса /api/auth/*. */
export const authClient = createAuthClient({
  plugins: [inferAdditionalFields<typeof auth>(), jwtClient(), magicLinkClient()],
});

export type AuthUser = typeof authClient.$Infer.Session.user;
