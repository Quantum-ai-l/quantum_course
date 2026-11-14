/**
 * Better Auth — вход, регистрация, сессии (ТЗ бэкенда, раздел 4.2). Только сервер.
 *
 * Таблицы и колонки названы по нашим правилам (snake_case); их схему создают
 * миграции Alembic (backend/migrations), сам Better Auth миграции не запускает.
 * FastAPI получает от фронта короткий JWT (плагин jwt) и проверяет его по /api/auth/jwks.
 */
import { hash, verify } from "@node-rs/argon2";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { jwt, magicLink } from "better-auth/plugins";
import { Pool } from "pg";
import { z } from "zod";
import { uuidv7 } from "@/server/ids";
import { localeFromUrl, sendAuthMail, toLocale } from "@/server/mail";
import { isCommonPassword } from "@/server/passwords";

const env = process.env;
const BASE_URL = env.BETTER_AUTH_URL ?? "http://localhost:3000";

const pool = new Pool({ connectionString: env.AUTH_DATABASE_URL, max: 10 });

/** Провайдер включается, только если в окружении заданы его ключи. */
function configured(...keys: (string | undefined)[]): boolean {
  return keys.every((k) => typeof k === "string" && k.length > 0);
}

const socialProviders = {
  ...(configured(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET) && {
    google: { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET! },
  }),
  ...(configured(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET) && {
    github: { clientId: env.GITHUB_CLIENT_ID!, clientSecret: env.GITHUB_CLIENT_SECRET! },
  }),
  ...(configured(env.MICROSOFT_CLIENT_ID, env.MICROSOFT_CLIENT_SECRET) && {
    // common — и личные, и рабочие / учебные аккаунты Microsoft
    microsoft: {
      clientId: env.MICROSOFT_CLIENT_ID!,
      clientSecret: env.MICROSOFT_CLIENT_SECRET!,
      tenantId: "common",
    },
  }),
  ...(configured(env.APPLE_CLIENT_ID, env.APPLE_CLIENT_SECRET) && {
    apple: {
      clientId: env.APPLE_CLIENT_ID!,
      clientSecret: env.APPLE_CLIENT_SECRET!,
      appBundleIdentifier: env.APPLE_APP_BUNDLE_IDENTIFIER,
    },
  }),
};

export type SocialProvider = "google" | "microsoft" | "apple" | "github";

/** Включённые провайдеры в порядке кнопок на экране входа. */
export function enabledProviders(): SocialProvider[] {
  const order: SocialProvider[] = ["google", "microsoft", "apple", "github"];
  return order.filter((p) => p in socialProviders);
}

/** Пароль из списка частых отклоняется при регистрации, сбросе и смене. */
const passwordPolicy = createAuthMiddleware(async (ctx) => {
  const body = (ctx.body ?? {}) as { password?: unknown; newPassword?: unknown };
  const candidate =
    ctx.path === "/sign-up/email"
      ? body.password
      : ctx.path === "/reset-password" || ctx.path === "/change-password"
        ? body.newPassword
        : undefined;
  if (typeof candidate === "string" && isCommonPassword(candidate)) {
    throw new APIError("BAD_REQUEST", {
      code: "PASSWORD_TOO_COMMON",
      message: "Password is too common",
    });
  }
});

export const auth = betterAuth({
  baseURL: BASE_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: pool,
  trustedOrigins: [BASE_URL, ...("apple" in socialProviders ? ["https://appleid.apple.com"] : [])],

  user: {
    modelName: "users",
    fields: {
      name: "full_name",
      emailVerified: "email_verified",
      image: "image_url",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
    additionalFields: {
      // input: false — при регистрации передать нельзя, ставит сервер
      role: { type: "string", input: false, defaultValue: "student", required: false },
      locale: {
        type: "string",
        input: true,
        defaultValue: "ru",
        required: false,
        validator: { input: z.enum(["kk", "ru", "en"]) },
      },
      labAccess: {
        type: "boolean",
        input: false,
        defaultValue: false,
        required: false,
        fieldName: "lab_access",
      },
      bannedAt: { type: "date", input: false, required: false, fieldName: "banned_at" },
    },
  },
  session: {
    modelName: "auth_sessions",
    fields: {
      userId: "user_id",
      expiresAt: "expires_at",
      ipAddress: "ip_address",
      userAgent: "user_agent",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
    expiresIn: 60 * 60 * 24 * 30, // 30 дней
    updateAge: 60 * 60 * 24, // продление раз в сутки при активности
  },
  account: {
    modelName: "auth_accounts",
    fields: {
      userId: "user_id",
      accountId: "account_id",
      providerId: "provider_id",
      accessToken: "access_token",
      refreshToken: "refresh_token",
      idToken: "id_token",
      accessTokenExpiresAt: "access_token_expires_at",
      refreshTokenExpiresAt: "refresh_token_expires_at",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
    // вход через провайдера с той же подтверждённой почтой добавляет способ входа,
    // а не создаёт второго пользователя
    accountLinking: {
      enabled: true,
      trustedProviders: ["google", "github", "microsoft", "apple"],
    },
  },
  verification: {
    modelName: "auth_verifications",
    fields: { expiresAt: "expires_at", createdAt: "created_at", updatedAt: "updated_at" },
  },

  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    password: {
      hash: (password) => hash(password), // argon2id; тот же формат пишет make seed
      verify: ({ hash: stored, password }) => verify(stored, password),
    },
    sendResetPassword: async ({ user, url }) => {
      sendAuthMail("reset", user.email, toLocale((user as { locale?: string }).locale), {
        url,
        name: user.name,
      });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60 * 24,
    sendVerificationEmail: async ({ user, url }) => {
      sendAuthMail("verify", user.email, toLocale((user as { locale?: string }).locale), {
        url,
        name: user.name,
      });
    },
  },
  socialProviders,

  rateLimit: {
    enabled: true,
    // в памяти процесса Next.js: платформа работает одним экземпляром
    storage: "memory",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 15 * 60, max: 10 },
      "/sign-in/magic-link": { window: 15 * 60, max: 10 },
      "/sign-up/email": { window: 60 * 60, max: 5 },
      "/request-password-reset": { window: 60 * 60, max: 5 },
      "/send-verification-email": { window: 60 * 60, max: 5 },
    },
  },

  advanced: {
    database: { generateId: () => uuidv7() },
  },

  hooks: { before: passwordPolicy },

  databaseHooks: {
    user: {
      create: {
        // у ссылки на почту нет имени — берём часть адреса до @
        before: async (user) => ({
          data: { ...user, name: user.name?.trim() || user.email.split("@")[0] },
        }),
      },
    },
    session: {
      create: {
        // заблокированному пользователю сессия не создаётся
        before: async (session) => {
          const { rows } = await pool.query<{ banned_at: Date | null }>(
            "SELECT banned_at FROM users WHERE id = $1",
            [session.userId],
          );
          return rows[0]?.banned_at ? false : undefined;
        },
      },
    },
  },

  plugins: [
    magicLink({
      expiresIn: 15 * 60,
      sendMagicLink: async ({ email, url }) => {
        sendAuthMail("magic", email, localeFromUrl(url), { url });
      },
    }),
    jwt({
      jwks: { keyPairConfig: { alg: "EdDSA", crv: "Ed25519" } },
      jwt: {
        issuer: env.AUTH_ISSUER ?? BASE_URL,
        audience: env.AUTH_AUDIENCE ?? BASE_URL,
        expirationTime: "15m",
        // роль и доступ — только подсказка фронту; FastAPI берёт их из базы
        definePayload: ({ user }) => ({ role: user.role, lab_access: user.labAccess }),
      },
      schema: {
        jwks: {
          modelName: "auth_jwks",
          fields: {
            publicKey: "public_key",
            privateKey: "private_key",
            createdAt: "created_at",
            expiresAt: "expires_at",
          },
        },
      },
    }),
  ],
});

export type Session = typeof auth.$Infer.Session;
