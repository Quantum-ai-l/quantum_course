"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AuthTabs } from "@/components/auth/AuthTabs";
import { ResendVerification } from "@/components/auth/ResendVerification";
import { SocialSignIn } from "@/components/auth/SocialSignIn";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { TextField } from "@/components/ui/TextField";
import { Link } from "@/i18n/routing";
import type { SocialProvider } from "@/lib/auth";
import { authClient } from "@/lib/auth-client";
import { safeNext } from "@/lib/safe-next";
import { useAuthErrorText } from "@/lib/use-api-error";

/** Регистрация: имя, почта, пароль. Роли, группы и университета нет (ТЗ фронтенда, 5.0). */
export function RegisterForm({ providers }: { providers: SocialProvider[] }) {
  const t = useTranslations("auth");
  const authError = useAuthErrorText();
  const locale = useLocale() as "kk" | "ru" | "en";
  const next = safeNext(useSearchParams().get("next"));
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const schema = z.object({
    name: z.string().trim().min(2, t("v.name")),
    email: z.string().trim().pipe(z.email(t("v.email"))),
    password: z.string().min(10, t("v.passwordMin")).max(128, t("v.passwordMax")),
  });
  type Values = z.infer<typeof schema>;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = handleSubmit(async ({ name, email, password }) => {
    setFormError(null);
    const { error } = await authClient.signUp.email({
      name,
      email,
      password,
      locale,
      callbackURL: `/${locale}/verify-email`,
    });
    if (!error) {
      setSentTo(email);
      return;
    }
    if (error.code === "PASSWORD_TOO_COMMON" || error.code === "PASSWORD_TOO_SHORT") {
      setError("password", { message: authError(error) });
    } else {
      setFormError(authError(error));
    }
  });

  if (sentTo) {
    return (
      <>
        <AuthTabs />
        <h1 className="font-serif text-h3">{t("checkEmailTitle")}</h1>
        <p className="mt-4 text-muted">{t("checkEmailText", { email: sentTo })}</p>
        <ResendVerification email={sentTo} startCooldown />
        <Link href="/login" className="mt-12 inline-block text-primary hover:underline">
          {t("toLogin")}
        </Link>
      </>
    );
  }

  return (
    <>
      <AuthTabs />
      <h1 className="sr-only">{t("tabRegister")}</h1>
      <div className="flex flex-col gap-6">
        <SocialSignIn providers={providers} next={next} />
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
          {formError && <Notice kind="error">{formError}</Notice>}
          <TextField label={t("name")} autoComplete="name" error={errors.name?.message} {...register("name")} />
          <TextField
            label={t("email")}
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register("email")}
          />
          <TextField
            label={t("password")}
            type="password"
            autoComplete="new-password"
            hint={t("passwordHint")}
            error={errors.password?.message}
            {...register("password")}
          />
          <Button type="submit" full loading={isSubmitting}>
            {t("submitRegister")}
          </Button>
        </form>
      </div>
    </>
  );
}
