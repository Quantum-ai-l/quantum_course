import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { DevicesAdmin } from "@/components/admin/DevicesAdmin";
import { getCurrentUser } from "@/lib/session";
import { requireAdmin } from "@/lib/admin/guard";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.nav" });
  return { title: `${t("devices")} · QazQuantum` };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  await requireAdmin();
  const me = await getCurrentUser();
  return <DevicesAdmin me={me?.name ?? ""} />;
}
