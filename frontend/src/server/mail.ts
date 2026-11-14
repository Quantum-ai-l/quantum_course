import nodemailer from "nodemailer";

/**
 * Письма входа (Better Auth). В разработке уходят в Mailpit (localhost:8025).
 * Отправка не ждёт ответа SMTP — так время ответа не выдаёт, есть ли аккаунт.
 */

export type Locale = "kk" | "ru" | "en";
type Kind = "verify" | "reset" | "magic";

const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST ?? "mailpit",
  port: Number(process.env.SMTP_PORT ?? 1025),
  secure: false,
});

const TEXTS: Record<Kind, Record<Locale, { subject: string; body: string }>> = {
  verify: {
    ru: {
      subject: "Подтвердите почту — DigitAlem Quantum",
      body: "Здравствуйте, {name}!\n\nЧтобы завершить регистрацию, откройте ссылку (действует 24 часа):\n{url}\n\nЕсли вы не регистрировались, просто проигнорируйте это письмо.",
    },
    kk: {
      subject: "Поштаңызды растаңыз — DigitAlem Quantum",
      body: "Сәлеметсіз бе, {name}!\n\nТіркелуді аяқтау үшін сілтемені ашыңыз (24 сағат жарамды):\n{url}\n\nЕгер сіз тіркелмесеңіз, хатты елемеңіз.",
    },
    en: {
      subject: "Confirm your email — DigitAlem Quantum",
      body: "Hello, {name}!\n\nTo finish signing up, open this link (valid for 24 hours):\n{url}\n\nIf you did not sign up, just ignore this email.",
    },
  },
  reset: {
    ru: {
      subject: "Сброс пароля — DigitAlem Quantum",
      body: "Здравствуйте, {name}!\n\nЧтобы задать новый пароль, откройте ссылку (действует 1 час):\n{url}\n\nЕсли вы не запрашивали сброс, ничего делать не нужно.",
    },
    kk: {
      subject: "Құпиясөзді қалпына келтіру — DigitAlem Quantum",
      body: "Сәлеметсіз бе, {name}!\n\nЖаңа құпиясөз орнату үшін сілтемені ашыңыз (1 сағат жарамды):\n{url}\n\nЕгер сіз сұрамасаңыз, ештеңе істеудің қажеті жоқ.",
    },
    en: {
      subject: "Password reset — DigitAlem Quantum",
      body: "Hello, {name}!\n\nTo set a new password, open this link (valid for 1 hour):\n{url}\n\nIf you did not request a reset, no action is needed.",
    },
  },
  magic: {
    ru: {
      subject: "Ссылка для входа — DigitAlem Quantum",
      body: "Здравствуйте!\n\nЧтобы войти без пароля, откройте ссылку (действует 15 минут, один раз):\n{url}\n\nЕсли вы не запрашивали вход, просто проигнорируйте это письмо.",
    },
    kk: {
      subject: "Кіру сілтемесі — DigitAlem Quantum",
      body: "Сәлеметсіз бе!\n\nҚұпиясөзсіз кіру үшін сілтемені ашыңыз (15 минут, бір рет жарамды):\n{url}\n\nЕгер сіз сұрамасаңыз, хатты елемеңіз.",
    },
    en: {
      subject: "Your sign-in link — DigitAlem Quantum",
      body: "Hello!\n\nTo sign in without a password, open this link (valid once, for 15 minutes):\n{url}\n\nIf you did not request it, just ignore this email.",
    },
  },
};

export function toLocale(value: unknown): Locale {
  return value === "kk" || value === "en" ? value : "ru";
}

/** Язык из адреса возврата: /kk/... → kk. Нужен для ссылки на почту — пользователя ещё может не быть. */
export function localeFromUrl(url: string): Locale {
  try {
    const callback = new URL(url).searchParams.get("callbackURL") ?? "";
    return toLocale(callback.split("/")[1]);
  } catch {
    return "ru";
  }
}

export function sendAuthMail(kind: Kind, to: string, locale: Locale, vars: { url: string; name?: string }) {
  const { subject, body } = TEXTS[kind][locale];
  const text = body.replace("{url}", vars.url).replace("{name}", vars.name || to);
  transport
    .sendMail({ from: process.env.MAIL_FROM ?? "no-reply@digitalem.kz", to, subject, text })
    .catch((err: unknown) => console.error("[mail] не удалось отправить письмо", kind, err));
}
