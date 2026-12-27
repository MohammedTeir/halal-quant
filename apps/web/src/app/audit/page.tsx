"use client";

import React, { useCallback, useEffect, useState } from "react";
import { IconRefresh } from "@/components/Icons";
import { useI18n } from "@/components/Providers";
import { CopyButton, EmptyState, PageHeader, formatDateTime, shortHash } from "@/components/Ui";
import { apiRequest } from "@/lib/api";
import type { AuditItem } from "@/lib/types";

export default function AuditPage() {
  const { lang, t } = useI18n();
  const [items, setItems] = useState<AuditItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiRequest<{ items: AuditItem[] }>("/api/v1/audit?limit=50");
      setItems(res.items);
    } catch {
      setError(t("actionFailed"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <PageHeader
        title={t("auditTitle")}
        lead={t("auditLead")}
        actions={
          <button
            type="button"
            className="btn"
            aria-disabled={loading}
            onClick={() => !loading && void load()}
          >
            <IconRefresh />
            <span>{loading ? t("refreshing") : t("refresh")}</span>
          </button>
        }
      />

      {error ? <p className="form-status form-status-error" role="alert">{error}</p> : null}

      <section className="card">
        {loading ? (
          <div className="skeleton" style={{ height: 220 }} />
        ) : items.length === 0 ? (
          <EmptyState title={t("emptyAuditTitle")} body={t("emptyAuditBody")} />
        ) : (
          <div className="table-scroll">
            <table className="ledger">
              <thead>
                <tr>
                  <th>{t("colEvent")}</th>
                  <th>{t("colReference")}</th>
                  <th className="num-col">{t("colRecordedAt")}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row, idx) => (
                  <tr key={`${row.action}-${row.created_at}-${idx}`}>
                    <td className="mono">{row.action}</td>
                    <td>
                      <span className="hash-chip mono">
                        {shortHash(row.subject)}
                        {row.subject ? <CopyButton value={row.subject} /> : null}
                      </span>
                    </td>
                    <td className="num-col mono">{formatDateTime(row.created_at, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
