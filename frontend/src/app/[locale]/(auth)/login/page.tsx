"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AuthTabs } from "@/components/auth/AuthTabs";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { TextField } from "@/components/ui/TextField";
import { Link, useRouter } from "@/i18n/routing";
import { useAuth } from "@/lib/auth";
import { useApiErrorText } from "@/lib/use-api-error";

/** Разрешаем переход только на внутренние адреса — защита от открытого редиректа. */
function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

function LoginForm() {
  const t = useTranslations("auth");
  const errorText = useApiErrorText();
  const { login } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [formError, setFormError] = useState<string | null>(null);

  const schema = z.object({
    email: z.string().trim().email(t("v.email")),
    password: z.string().min(1, t("v.required")),
  });
  type Values = z.infer<typeof schema>;

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setFormError(null);
    try {
      await login(email, password);
      router.replace(safeNext(params.get("next")));
    } catch (err) {
      setFormError(errorText(err));
    }
  });

  return (
    <>
      <AuthTabs />
      <h1 className="sr-only">{t("tabLogin")}</h1>
      {params.get("reset") === "1" && (
        <div className="mb-6">
          <Notice kind="success">{t("resetDone")}</Notice>
        </div>
      )}
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
        {formError && <Notice kind="error">{formError}</Notice>}
        <TextField
          label={t("email")}
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...register("email")}
        />
        <div className="flex flex-col gap-2">
          <TextField
            label={t("password")}
            type="password"
            autoComplete="current-password"
            error={errors.password?.message}
            {...register("password")}
          />
          <Link href="/forgot-password" className="self-end text-code text-primary hover:underline">
            {t("forgot")}
          </Link>
        </div>
        <Button type="submit" full loading={isSubmitting}>
          {t("submitLogin")}
        </Button>
      </form>
    </>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
