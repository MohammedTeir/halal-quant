"use client";

import React, { useCallback, useEffect, useState } from "react";
import { IconRefresh } from "@/components/Icons";
import { useI18n } from "@/components/Providers";
import {
  EmptyState,
  PageHeader,
  StatusPill,
  formatDateTime,
  statusTone,
} from "@/components/Ui";
import { apiRequest } from "@/lib/api";
import type { DecisionItem, SignalItem } from "@/lib/types";

export default function SignalsPage() {
  const { lang, t } = useI18n();
  const [signals, setSignals] = useState<SignalItem[]>([]);
  const [decisions, setDecisions] = useState<DecisionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [s, d] = await Promise.all([
        apiRequest<{ items: SignalItem[] }>("/api/v1/signals?limit=50"),
        apiRequest<{ items: DecisionItem[] }>("/api/v1/decisions?limit=50"),
      ]);
      setSignals(s.items);
      setDecisions(d.items);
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
        title={t("signalsTitle")}
        lead={t("signalsLead")}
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
        <div className="card-head">
          <h2>{t("technicalSignals")}</h2>
          <StatusPill tone="neutral">{signals.length}</StatusPill>
        </div>
        {loading ? (
          <div className="skeleton" style={{ height: 180 }} />
        ) : signals.length === 0 ? (
          <EmptyState title={t("emptySignalsTitle")} body={t("emptySignalsBody")} />
        ) : (
          <div className="table-scroll">
            <table className="ledger">
              <thead>
                <tr>
                  <th>{t("colAsset")}</th>
                  <th>{t("colStrategy")}</th>
                  <th>{t("colTimeframe")}</th>
                  <th>{t("colSignal")}</th>
                  <th className="num-col">{t("colBarTime")}</th>
                </tr>
              </thead>
              <tbody>
                {signals.map((item) => (
                  <tr key={item.event_id}>
                    <td className="mono" style={{ fontWeight: 500 }}>{item.symbol}</td>
                    <td>{item.strategy}</td>
                    <td className="mono">{item.timeframe}</td>
                    <td><StatusPill tone="blue">{item.action}</StatusPill></td>
                    <td className="num-col mono">{formatDateTime(item.bar_time, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>{t("decisionEvaluations")}</h2>
          <StatusPill tone="neutral">{decisions.length}</StatusPill>
        </div>
        {loading ? (
          <div className="skeleton" style={{ height: 180 }} />
        ) : decisions.length === 0 ? (
          <EmptyState title={t("emptyDecisionsTitle")} body={t("emptyDecisionsBody")} />
        ) : (
          <div className="table-scroll">
            <table className="ledger">
              <thead>
                <tr>
                  <th>{t("colAsset")}</th>
                  <th>{t("colStatus")}</th>
                  <th>{t("colReason")}</th>
                </tr>
              </thead>
              <tbody>
                {decisions.map((d) => {
                  const status = d.status || d.decision || "RECORDED";
                  return (
                    <tr key={d.evaluation_id}>
                      <td className="mono" style={{ fontWeight: 500 }}>
                        {d.snapshot?.signal?.symbol || d.signal_id || d.evaluation_id}
                      </td>
                      <td><StatusPill tone={statusTone(status)}>{status}</StatusPill></td>
                      <td>{d.explanation || d.reason || d.reasons?.join(", ") || d.evaluation_id}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
