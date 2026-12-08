"use client";

import { FileUp, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { ConfirmDialog } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/LinkButton";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Link, useRouter } from "@/i18n/routing";
import { api } from "@/lib/api";
import type { CircuitListItem } from "@/lib/content";
import { ImportDialog } from "./ImportDialog";

/** «Схемы» в кабинете (ТЗ фронтенда, 5.5): таблица своих схем, «Новая схема», «Импорт OpenQASM», удаление. */
export function MyCircuits({ circuits }: { circuits: CircuitListItem[] }) {
  const t = useTranslations("app.circuits");
  const format = useFormatter();
  const router = useRouter();
  const [importing, setImporting] = useState(false);
  const [removing, setRemoving] = useState<CircuitListItem | null>(null);
  const [error, setError] = useState(false);

  const remove = async () => {
    if (!removing) return;
    setError(false);
    try {
      await api(`/circuits/${removing.id}`, { method: "DELETE" });
      setRemoving(null);
      router.refresh();
    } catch {
      setRemoving(null);
      setError(true);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <SectionHeading level={1} title={t("title")} />
        <div className="flex flex-wrap gap-4">
          <Button variant="secondary" onClick={() => setImporting(true)}>
            <FileUp aria-hidden="true" size={16} strokeWidth={1.5} /> {t("importBtn")}
          </Button>
          <LinkButton href="/composer">{t("new")}</LinkButton>
        </div>
      </div>
      {error && (
        <p role="alert" className="border-l-2 border-danger bg-surface px-4 py-2">
          {t("deleteError")}
        </p>
      )}
      {circuits.length === 0 ? (
        <EmptyState title={t("emptyTitle")} text={t("emptyText")}>
          <LinkButton href="/composer" variant="secondary">{t("emptyAction")}</LinkButton>
        </EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-line text-label uppercase text-muted">
                <th scope="col" className="py-2 pr-4 font-medium">{t("name")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("qubits")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("gates")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("updated")}</th>
                <th scope="col" className="py-2"><span className="sr-only">{t("actions")}</span></th>
              </tr>
            </thead>
            <tbody>
              {circuits.map((c) => (
                <tr key={c.id} className="border-b border-line">
                  <th scope="row" className="py-4 pr-4 font-medium">
                    <Link href={`/composer/${c.id}`} className="text-ink hover:text-primary">{c.title}</Link>
                  </th>
                  <td className="py-4 pr-4 font-mono text-code">{c.num_qubits}</td>
                  <td className="py-4 pr-4 font-mono text-code">{c.gates}</td>
                  <td className="py-4 pr-4 font-mono text-code text-muted">
                    {format.dateTime(new Date(c.updated_at), { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Almaty" })}
                  </td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      onClick={() => setRemoving(c)}
                      className="inline-flex h-11 items-center gap-2 rounded px-4 text-danger hover:bg-surface"
                    >
                      <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} /> {t("remove")}
                      <span className="sr-only">: {c.title}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
      {removing && (
        <ConfirmDialog
          title={t("removeTitle")}
          text={t("removeText", { title: removing.title })}
          confirm={t("remove")}
          danger
          onConfirm={() => void remove()}
          onCancel={() => setRemoving(null)}
        />
      )}
    </>
  );
}
