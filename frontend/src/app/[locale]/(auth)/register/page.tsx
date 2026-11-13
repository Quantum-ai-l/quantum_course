"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AuthTabs } from "@/components/auth/AuthTabs";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { TextField } from "@/components/ui/TextField";
import { Link } from "@/i18n/routing";
import { api, ApiError } from "@/lib/api";
import { useApiErrorText } from "@/lib/use-api-error";

export default function RegisterPage() {
  const t = useTranslations("auth");
  const errorText = useApiErrorText();
  const locale = useLocale();
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const schema = z
    .object({
      full_name: z.string().trim().min(2, t("v.fullName")),
      email: z.string().trim().email(t("v.email")),
      password: z.string().min(10, t("v.passwordMin")),
      confirm: z.string(),
    })
    .refine((v) => v.password === v.confirm, { path: ["confirm"], message: t("v.passwordMatch") });
  type Values = z.infer<typeof schema>;

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = handleSubmit(async ({ full_name, email, password }) => {
    setFormError(null);
    try {
      await api("/auth/register", {
        method: "POST",
        body: { full_name, email, password, locale },
        retry: false,
      });
      setSentTo(email);
    } catch (err) {
      // Ошибки, относящиеся к полю, показываем у поля.
      if (err instanceof ApiError && err.errors.length) {
        for (const e of err.errors) {
          if (e.field === "email" || e.field === "password") {
            setError(e.field, { message: errorText(new ApiError(err.status, e.code)) });
          }
        }
        if (!err.errors.some((e) => e.field === "email" || e.field === "password")) {
          setFormError(errorText(err));
        }
      } else {
        setFormError(errorText(err));
      }
    }
  });

  if (sentTo) {
    return (
      <>
        <AuthTabs />
        <h1 className="font-serif text-h3">{t("checkEmailTitle")}</h1>
        <p className="mt-4 text-muted">{t("checkEmailText", { email: sentTo })}</p>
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
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
        {formError && <Notice kind="error">{formError}</Notice>}
        <TextField
          label={t("fullName")}
          autoComplete="name"
          error={errors.full_name?.message}
          {...register("full_name")}
        />
        <TextField
          label={t("email")}
          type="email"
          autoComplete="email"
          hint={t("emailHint")}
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
        <TextField
          label={t("passwordConfirm")}
          type="password"
          autoComplete="new-password"
          error={errors.confirm?.message}
          {...register("confirm")}
        />
        <Button type="submit" full loading={isSubmitting}>
          {t("submitRegister")}
        </Button>
        <p className="text-code text-muted">{t("roleNote")}</p>
      </form>
    </>
  );
}
