"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { IconRefresh } from "@/components/Icons";
import { useI18n } from "@/components/Providers";
import { EmptyState, PageHeader, StatusPill } from "@/components/Ui";
import { apiRequest } from "@/lib/api";
import type { NotificationPreviewResponse } from "@/lib/types";

export default function NotificationsPage() {
  const { lang, t } = useI18n();
  const [data, setData] = useState<NotificationPreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(
        await apiRequest<NotificationPreviewResponse>(
          `/api/v1/notifications/preview?language=${lang}`,
        ),
      );
    } catch {
      setError(t("actionFailed"));
    } finally {
      setLoading(false);
    }
  }, [lang, t]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <PageHeader
        title={t("notificationsTitle")}
        lead={t("notificationsLead")}
        actions={
          <>
            <StatusPill tone="ochre">{t("previewBadge")}</StatusPill>
            <Link href="/account/" className="btn">
              {t("configureDeliveryLink")}
            </Link>
            <button
              type="button"
              className="btn"
              aria-disabled={loading}
              onClick={() => !loading && void load()}
            >
              <IconRefresh />
              <span>{loading ? t("refreshing") : t("refresh")}</span>
            </button>
          </>
        }
      />

      {error ? <p className="form-status form-status-error" role="alert">{error}</p> : null}

      {loading && !data ? (
        <div className="skeleton" style={{ height: 180 }} />
      ) : !data || data.items.length === 0 ? (
        <section className="card">
          <EmptyState
            title={t("emptyAlertsTitle")}
            body={t("emptyAlertsBody")}
            actionHref="/account/"
            actionLabel={t("configureDeliveryLink")}
          />
        </section>
      ) : (
        <div className="equal-col">
          {data.items.map((item, idx) => (
            <article key={`${item.symbol ?? "alert"}-${idx}`} className="card">
              <div className="card-head">
                <StatusPill tone="ochre">{t("previewBadge")}</StatusPill>
                {item.symbol ? <span className="mono">{item.symbol}</span> : null}
              </div>
              <pre className="code-block">{item.texts?.[lang] || item.text || ""}</pre>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
