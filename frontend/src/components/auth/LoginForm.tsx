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
import { Link, useRouter } from "@/i18n/routing";
import type { SocialProvider } from "@/lib/auth";
import { authClient } from "@/lib/auth-client";
import { safeNext } from "@/lib/safe-next";
import { useAuthErrorText } from "@/lib/use-api-error";

type Mode = "password" | "link";

export function LoginForm({ providers }: { providers: SocialProvider[] }) {
  const t = useTranslations("auth");
  const authError = useAuthErrorText();
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));

  const [mode, setMode] = useState<Mode>("password");
  const [formError, setFormError] = useState<string | null>(() => {
    const e = params.get("error");
    if (e === "social") return t("errorSocial");
    if (e) return t("errorLink");
    return null;
  });
  const [unverified, setUnverified] = useState<string | null>(null);
  const [linkSentTo, setLinkSentTo] = useState<string | null>(null);

  const schema = z.object({
    email: z.string().trim().pipe(z.email(t("v.email"))),
    password: mode === "password" ? z.string().min(1, t("v.required")) : z.string().optional(),
  });
  type Values = z.infer<typeof schema>;
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setFormError(null);
    setUnverified(null);
    if (mode === "link") {
      const { error } = await authClient.signIn.magicLink({
        email,
        callbackURL: `/${locale}${next === "/" ? "" : next}`,
        errorCallbackURL: `/${locale}/login?error=link`,
      });
      if (error) setFormError(authError(error));
      else setLinkSentTo(email);
      return;
    }
    const { error } = await authClient.signIn.email({ email, password: password ?? "" });
    if (!error) {
      router.replace(next);
      router.refresh();
      return;
    }
    if (error.code === "EMAIL_NOT_VERIFIED") setUnverified(email);
    else setFormError(authError(error));
  });

  if (linkSentTo) {
    return (
      <>
        <AuthTabs />
        <h1 className="font-serif text-h3">{t("checkEmailTitle")}</h1>
        <p className="mt-4 text-muted">{t("magicSent", { email: linkSentTo })}</p>
        <button
          type="button"
          onClick={() => setLinkSentTo(null)}
          className="mt-12 text-primary hover:underline"
        >
          {t("toLogin")}
        </button>
      </>
    );
  }

  return (
    <>
      <AuthTabs />
      <h1 className="sr-only">{t("tabLogin")}</h1>
      {params.get("reset") === "1" && (
        <div className="mb-6">
          <Notice kind="success">{t("resetDone")}</Notice>
        </div>
      )}
      <div className="flex flex-col gap-6">
        <SocialSignIn providers={providers} next={next} />
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
          {formError && <Notice kind="error">{formError}</Notice>}
          {unverified && (
            <Notice kind="error">
              <span className="block">{t("notVerified")}</span>
              <ResendVerification email={unverified} />
            </Notice>
          )}
          <TextField
            label={t("email")}
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register("email")}
          />
          {mode === "password" && (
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
          )}
          <Button type="submit" full loading={isSubmitting}>
            {mode === "password" ? t("submitLogin") : t("magicSubmit")}
          </Button>
          <button
            type="button"
            onClick={() => {
              setMode(mode === "password" ? "link" : "password");
              setFormError(null);
            }}
            className="self-center text-primary hover:underline"
          >
            {mode === "password" ? t("magicToggle") : t("passwordToggle")}
          </button>
        </form>
      </div>
    </>
  );
}
