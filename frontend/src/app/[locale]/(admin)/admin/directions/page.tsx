import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { DirectionsAdmin } from "@/components/admin/DirectionsAdmin";
import { requireAdmin } from "@/lib/admin/guard";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.nav" });
  return { title: `${t("directions")} · QazQuantum` };
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  await requireAdmin();
  return <DirectionsAdmin />;
}
