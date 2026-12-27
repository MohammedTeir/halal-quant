"use client";

import React, { useCallback, useEffect, useState } from "react";
import { IconRefresh } from "@/components/Icons";
import { useI18n } from "@/components/Providers";
import {
  EmptyState,
  PageHeader,
  StatusPill,
  formatCurrency,
  formatDateTime,
  formatNumber,
  statusTone,
} from "@/components/Ui";
import { apiRequest } from "@/lib/api";
import type { PortfolioResponse } from "@/lib/types";

export default function PortfolioPage() {
  const { lang, t } = useI18n();
  const [data, setData] = useState<PortfolioResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await apiRequest<PortfolioResponse>("/api/v1/portfolio"));
    } catch {
      setError(t("actionFailed"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const proofs = data?.proofs
    ? [
        [t("proofCashAccount"), data.proofs.cash_account_verified],
        [t("proofSettledCash"), data.proofs.settled_cash_verified],
        [t("proofLendingOff"), data.proofs.lending_disabled_verified],
        [t("proofBorrowingOff"), data.proofs.borrowing_disabled_verified],
        [t("proofPositionsComplete"), data.proofs.positions_complete],
        [t("proofOrdersComplete"), data.proofs.orders_complete],
      ]
    : [];

  return (
    <>
      <PageHeader
        title={t("portfolioTitle")}
        lead={t("portfolioLead")}
        actions={
          <>
            {data ? <StatusPill tone={statusTone(data.status)}>{data.status}</StatusPill> : null}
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
        <div className="skeleton" style={{ height: 220 }} />
      ) : !data || data.status === "UNAVAILABLE" ? (
        <section className="card">
          <EmptyState title={t("emptyPortfolioTitle")} body={t("emptyPortfolioBody")} />
        </section>
      ) : (
        <>
          <section className="kpi-grid">
            <article className="kpi-card">
              <span className="kpi-label">{t("reportedEquity")}</span>
              <strong className="kpi-value mono">{formatCurrency(data.equity, lang)}</strong>
              <span className="kpi-note mono">{formatDateTime(data.observed_at, lang)}</span>
            </article>
            <article className="kpi-card">
              <span className="kpi-label">{t("reportedCash")}</span>
              <strong className="kpi-value mono">{formatCurrency(data.reported_cash, lang)}</strong>
              <span className="kpi-note">{data.provider || "broker"}</span>
            </article>
            <article className="kpi-card">
              <span className="kpi-label">{t("settledCash")}</span>
              <strong className={`kpi-value ${data.settled_cash === null ? "accent-ochre" : "mono"}`}>
                {data.settled_cash === null ? t("unverified") : formatCurrency(data.settled_cash, lang)}
              </strong>
              <span className="kpi-note">{t("proofSettledCash")}</span>
            </article>
            <article className="kpi-card">
              <span className="kpi-label">{t("openOrders")}</span>
              <strong className="kpi-value mono">{formatNumber(data.open_order_count ?? 0, lang)}</strong>
              <span className="kpi-note">{t("portfolioFootnote")}</span>
            </article>
          </section>

          <div className="two-col">
            <section className="card">
              <div className="card-head">
                <h2>{t("positionsTitle")}</h2>
              </div>
              {data.positions.length === 0 ? (
                <EmptyState title={t("emptyPositionsTitle")} body={t("emptyPositionsBody")} />
              ) : (
                <div className="table-scroll">
                  <table className="ledger">
                    <thead>
                      <tr>
                        <th>{t("colAsset")}</th>
                        <th className="num-col">{t("colQuantity")}</th>
                        <th className="num-col">{t("colSellable")}</th>
                        <th className="num-col">{t("colMarketValue")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.positions.map((pos) => (
                        <tr key={pos.symbol}>
                          <td className="mono" style={{ fontWeight: 500 }}>{pos.symbol}</td>
                          <td className="num-col mono">{formatNumber(pos.quantity, lang)}</td>
                          <td className="num-col mono">{formatNumber(pos.sellable_quantity, lang)}</td>
                          <td className="num-col mono">{formatCurrency(pos.market_value, lang)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <h2>{t("proofsTitle")}</h2>
              </div>
              <div className="kv-list">
                {proofs.map(([label, ok]) => (
                  <div className="kv-row" key={String(label)}>
                    <span className="kv-key">{label}</span>
                    <StatusPill tone={ok ? "pine" : "ochre"}>
                      {ok ? t("verified") : t("notVerified")}
                    </StatusPill>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </>
  );
}
