"use client";

import React, { useCallback, useEffect, useState } from "react";
import { IconRefresh } from "@/components/Icons";
import { useI18n } from "@/components/Providers";
import { CopyButton, EmptyState, PageHeader, StatusPill, formatNumber, shortHash } from "@/components/Ui";
import { apiRequest } from "@/lib/api";
import type { ResearchResponse } from "@/lib/types";

export default function ResearchPage() {
  const { lang, t } = useI18n();
  const [data, setData] = useState<ResearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await apiRequest<ResearchResponse>("/api/v1/dashboard/research"));
    } catch {
      setError(t("actionFailed"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const labelFor = (label: string) => {
    if (label === "portfolio") return t("reportPortfolio");
    if (label === "validation") return t("reportValidation");
    if (label === "gold") return t("reportGold");
    return label;
  };

  return (
    <>
      <PageHeader
        title={t("researchTitle")}
        lead={t("researchLead")}
        actions={
          <>
            <StatusPill tone="ochre">{t("incomplete")}</StatusPill>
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
        <div className="equal-col">
          <div className="skeleton" style={{ height: 220 }} />
          <div className="skeleton" style={{ height: 220 }} />
        </div>
      ) : !data || data.items.length === 0 ? (
        <section className="card">
          <EmptyState title={t("emptyResearchTitle")} body={t("emptyResearchBody")} />
        </section>
      ) : (
        <div className="equal-col">
          {data.items.map((item) => (
            <section key={item.filename} className="card">
              <div className="card-head">
                <h2>{labelFor(item.label)}</h2>
                <StatusPill tone={item.available ? "ochre" : "neutral"}>
                  {item.available ? t("incomplete") : t("reportUnavailable")}
                </StatusPill>
              </div>
              <div className="kv-list">
                {item.status ? (
                  <div className="kv-row">
                    <span className="kv-key">{t("colStatus")}</span>
                    <span className="kv-val mono">{item.status}</span>
                  </div>
                ) : null}
                {item.tests_passed ? (
                  <div className="kv-row">
                    <span className="kv-key">{t("testsSnapshot")}</span>
                    <span className="kv-val mono">{formatNumber(item.tests_passed, lang)}</span>
                  </div>
                ) : null}
                {item.source_sha256 ? (
                  <div className="kv-row">
                    <span className="kv-key">SHA-256</span>
                    <span className="hash-chip mono">
                      {shortHash(item.source_sha256)}
                      <CopyButton value={item.source_sha256} />
                    </span>
                  </div>
                ) : null}
                {item.gates?.checks
                  ? Object.entries(item.gates.checks).map(([key, ok]) => (
                      <div className="kv-row" key={key}>
                        <span className="kv-key">{key.replaceAll("_", " ")}</span>
                        <StatusPill tone={ok ? "pine" : "ochre"}>
                          {ok ? t("passed") : t("notPassed")}
                        </StatusPill>
                      </div>
                    ))
                  : null}
              </div>
              <p className="field-hint mono" style={{ display: "block", marginTop: 14 }}>
                {item.filename}
              </p>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
