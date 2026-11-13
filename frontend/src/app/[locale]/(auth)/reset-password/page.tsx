"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { TextField } from "@/components/ui/TextField";
import { Link, useRouter } from "@/i18n/routing";
import { api, ApiError } from "@/lib/api";
import { useApiErrorText } from "@/lib/use-api-error";

function ResetForm() {
  const t = useTranslations("auth");
  const errorText = useApiErrorText();
  const router = useRouter();
  const token = useSearchParams().get("token");
  const [formError, setFormError] = useState<string | null>(null);

  const schema = z
    .object({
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

  if (!token) return <Notice kind="error">{errorText(new ApiError(400, "TOKEN_INVALID"))}</Notice>;

  const onSubmit = handleSubmit(async ({ password }) => {
    setFormError(null);
    try {
      await api("/auth/password/reset", { method: "POST", body: { token, password }, retry: false });
      router.replace("/login?reset=1");
    } catch (err) {
      if (err instanceof ApiError && err.errors.some((e) => e.field === "password")) {
        setError("password", { message: errorText(err) });
      } else {
        setFormError(errorText(err));
      }
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-6">
      {formError && <Notice kind="error">{formError}</Notice>}
      <TextField
        label={t("newPassword")}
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
        {t("resetSubmit")}
      </Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  const t = useTranslations("auth");
  return (
    <>
      <h1 className="font-serif text-h3">{t("resetTitle")}</h1>
      <Suspense>
        <ResetForm />
      </Suspense>
      <Link href="/login" className="mt-12 inline-block text-primary hover:underline">
        {t("toLogin")}
      </Link>
    </>
  );
}
