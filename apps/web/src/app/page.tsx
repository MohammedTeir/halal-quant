"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { IconRefresh } from "@/components/Icons";
import { useI18n } from "@/components/Providers";
import { EmptyState, PageHeader, StatusPill, formatDateTime, formatNumber } from "@/components/Ui";
import { apiRequest } from "@/lib/api";
import type { OverviewResponse, SignalItem } from "@/lib/types";

export default function OverviewPage() {
  const { lang, t } = useI18n();
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [signals, setSignals] = useState<SignalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [o, s] = await Promise.all([
        apiRequest<OverviewResponse>("/api/v1/dashboard/overview"),
        apiRequest<{ items: SignalItem[] }>("/api/v1/signals?limit=5"),
      ]);
      setOverview(o);
      setSignals(s.items);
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
        title={t("overviewTitle")}
        lead={t("overviewLead")}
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

      <section className="kpi-grid" aria-label={t("overviewTitle")}>
        <article className="kpi-card">
          <span className="kpi-label">{t("signalsReceived")}</span>
          <strong className="kpi-value num">
            {loading && !overview ? "…" : formatNumber(overview?.counts.signals ?? 0, lang)}
          </strong>
          <span className="kpi-note">{t("signalsHint")}</span>
        </article>
        <article className="kpi-card">
          <span className="kpi-label">{t("decisionsRecorded")}</span>
          <strong className="kpi-value num">
            {loading && !overview ? "…" : formatNumber(overview?.counts.decisions ?? 0, lang)}
          </strong>
          <span className="kpi-note">{t("decisionsHint")}</span>
        </article>
        <article className="kpi-card">
          <span className="kpi-label">{t("auditEvents")}</span>
          <strong className="kpi-value num">
            {loading && !overview ? "…" : formatNumber(overview?.counts.audit ?? 0, lang)}
          </strong>
          <span className="kpi-note">{t("auditHint")}</span>
        </article>
        <article className="kpi-card">
          <span className="kpi-label">{t("liveTrading")}</span>
          <strong className="kpi-value accent-ochre">{t("disabled")}</strong>
          <span className="kpi-note">{t("noExecutorHint")}</span>
        </article>
      </section>

      <div className="two-col">
        <section className="card">
          <div className="card-head">
            <h2>{t("latestSignals")}</h2>
            <Link href="/signals/" className="btn btn-sm">
              {t("viewAllSignals")}
            </Link>
          </div>
          {loading && !overview ? (
            <div className="skeleton" style={{ height: 140 }} />
          ) : signals.length === 0 ? (
            <EmptyState
              title={t("emptySignalsTitle")}
              body={t("emptySignalsBody")}
              actionHref="/research/"
              actionLabel={t("navResearch")}
            />
          ) : (
            <div className="table-scroll">
              <table className="ledger">
                <thead>
                  <tr>
                    <th>{t("colAsset")}</th>
                    <th>{t("colStrategy")}</th>
                    <th>{t("colTimeframe")}</th>
                    <th>{t("colSignal")}</th>
                  </tr>
                </thead>
                <tbody>
                  {signals.map((item) => (
                    <tr key={item.event_id}>
                      <td className="mono" style={{ fontWeight: 500 }}>{item.symbol}</td>
                      <td>{item.strategy}</td>
                      <td className="mono">{item.timeframe}</td>
                      <td>
                        <StatusPill tone="blue">{item.action}</StatusPill>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <h2>{t("operationalStatus")}</h2>
            <StatusPill tone="ochre">{t("milestoneValue")}</StatusPill>
          </div>
          <div className="kv-list">
            <div className="kv-row">
              <span className="kv-key">{t("authorizedBuying")}</span>
              <StatusPill tone="ochre">{t("unavailable")}</StatusPill>
            </div>
            <div className="kv-row">
              <span className="kv-key">{t("performanceAcceptance")}</span>
              <StatusPill tone="ochre">{t("incomplete")}</StatusPill>
            </div>
            <div className="kv-row">
              <span className="kv-key">{t("telegramSetup")}</span>
              <Link href="/account/" className="kv-val kv-link">
                {t("configureInAccount")}
              </Link>
            </div>
            <div className="kv-row">
              <span className="kv-key">{t("dashboardUpdated")}</span>
              <span className="kv-val num">
                {overview ? formatDateTime(overview.as_of, lang) : "N/A"}
              </span>
            </div>
          </div>
          <p className="field-hint" style={{ display: "block", marginTop: 14 }}>
            {t("statusFootnote")}
          </p>
        </section>
      </div>
    </>
  );
}
