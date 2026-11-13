"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { TextField } from "@/components/ui/TextField";
import { Link } from "@/i18n/routing";
import { api } from "@/lib/api";
import { useApiErrorText } from "@/lib/use-api-error";

export default function ForgotPasswordPage() {
  const t = useTranslations("auth");
  const errorText = useApiErrorText();
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const schema = z.object({ email: z.string().trim().email(t("v.email")) });
  type Values = z.infer<typeof schema>;
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = handleSubmit(async ({ email }) => {
    setFormError(null);
    try {
      await api("/auth/password/forgot", { method: "POST", body: { email }, retry: false });
      setDone(true);
    } catch (err) {
      setFormError(errorText(err));
    }
  });

  return (
    <>
      <h1 className="font-serif text-h3">{t("forgotTitle")}</h1>
      {done ? (
        <div className="mt-6">
          <Notice kind="success">{t("forgotDone")}</Notice>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-6">
          <p className="text-muted">{t("forgotText")}</p>
          {formError && <Notice kind="error">{formError}</Notice>}
          <TextField
            label={t("email")}
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register("email")}
          />
          <Button type="submit" full loading={isSubmitting}>
            {t("forgotSubmit")}
          </Button>
        </form>
      )}
      <Link href="/login" className="mt-12 inline-block text-primary hover:underline">
        {t("toLogin")}
      </Link>
    </>
  );
}
