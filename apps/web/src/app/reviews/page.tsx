"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { IconAlert, IconRefresh } from "@/components/Icons";
import { useAuth, useI18n, useToast } from "@/components/Providers";
import {
  CopyButton,
  EmptyState,
  Field,
  PageHeader,
  StatusPill,
  formatDateTime,
  shortHash,
  statusTone,
} from "@/components/Ui";
import { ApiError, apiRequest } from "@/lib/api";

type ReviewEndpointKind = "methodology" | "asset" | "policy";
type HistoryKind = "methodology" | "asset" | "policy" | "risk" | "kill" | "release" | "divestment";

interface ControlHistoryItem {
  record_id: string;
  kind: string;
  scope: string;
  actor: string;
  received_at: string;
  effective_at: string;
  expires_at: string | null;
  request_sha256: string;
  payload: Record<string, unknown>;
}

interface ParsedPreview {
  recordId: string;
  scope: string;
  status: string;
  expiresAt: string;
  documentSha: string;
  flags: string[];
}

const ENDPOINT_MAP: Record<ReviewEndpointKind, string> = {
  methodology: "/api/v1/controls/reviews/methodologies",
  asset: "/api/v1/controls/reviews/assets",
  policy: "/api/v1/controls/reviews/policies",
};

const HISTORY_KINDS: HistoryKind[] = [
  "methodology",
  "asset",
  "policy",
  "risk",
  "kill",
  "release",
  "divestment",
];

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function asStr(val: unknown): string {
  return typeof val === "string" ? val : "";
}

function buildPreview(kind: ReviewEndpointKind, parsed: Record<string, unknown>): ParsedPreview {
  const assessment = asRecord(parsed.assessment);
  const instrument = asRecord(parsed.instrument);
  const evidence =
    asRecord(parsed.evidence) || asRecord(assessment?.evidence) || asRecord(instrument?.evidence);
  const recordId = asStr(parsed.record_id);
  const scope =
    kind === "asset"
      ? asStr(assessment?.symbol)
      : kind === "methodology"
        ? asStr(parsed.methodology_id)
        : asStr(parsed.account_id);
  const status = kind === "asset" ? asStr(assessment?.status) : asStr(parsed.status);
  const expiresAt = asStr(evidence?.expires_at);
  const documentSha = asStr(evidence?.document_sha256);
  const flags: string[] = [];
  if (kind === "asset") {
    for (const [label, value] of [
      ["business_activity_pass", assessment?.business_activity_pass],
      ["financial_ratios_pass", assessment?.financial_ratios_pass],
      ["settlement_and_possession_pass", instrument?.settlement_and_possession_pass],
    ] as const) {
      flags.push(`${label}: ${value === null || value === undefined ? "null" : String(value)}`);
    }
  }
  return { recordId, scope, status, expiresAt, documentSha, flags };
}

function extractRevisionStatus(item: ControlHistoryItem): string {
  const p = item.payload;
  const assessment = asRecord(p.assessment);
  return asStr(assessment?.status) || asStr(p.status) || item.kind.toUpperCase();
}

export default function ReviewsPage() {
  const { lang, t } = useI18n();
  const { user, csrf } = useAuth();
  const { push } = useToast();

  const isReviewer = user?.role === "reviewer";

  const [kind, setKind] = useState<ReviewEndpointKind>("asset");
  const [payloadText, setPayloadText] = useState("");
  const [payloadError, setPayloadError] = useState("");
  const [attested, setAttested] = useState(false);
  const [attestError, setAttestError] = useState("");
  const [formNotice, setFormNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [historyKind, setHistoryKind] = useState<HistoryKind>("asset");
  const [historyScope, setHistoryScope] = useState("");
  const [historyScopeError, setHistoryScopeError] = useState("");
  const [historyItems, setHistoryItems] = useState<ControlHistoryItem[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);

  const payloadRef = useRef<HTMLTextAreaElement>(null);
  const attestRef = useRef<HTMLInputElement>(null);
  const scopeRef = useRef<HTMLInputElement>(null);

  const preview = useMemo(() => {
    const trimmed = payloadText.trim();
    if (!trimmed) return null;
    try {
      const parsed = asRecord(JSON.parse(trimmed));
      if (!parsed) return null;
      return buildPreview(kind, parsed);
    } catch {
      return null;
    }
  }, [kind, payloadText]);

  const loadHistory = useCallback(
    async (targetKind: HistoryKind, targetScope: string) => {
      const cleanScope = targetScope.trim();
      if (!cleanScope) {
        setHistoryScopeError(t("reviewsHistoryScopeRequired"));
        scopeRef.current?.focus();
        return;
      }
      setHistoryScopeError("");
      setHistoryLoading(true);
      try {
        const res = await apiRequest<{ items: ControlHistoryItem[] }>(
          `/api/v1/controls/history?kind=${encodeURIComponent(targetKind)}&scope=${encodeURIComponent(cleanScope)}`,
        );
        setHistoryItems(res.items);
        setHistoryLoaded(true);
      } catch (err) {
        push(err instanceof ApiError ? err.message : t("actionFailed"), "crimson");
      } finally {
        setHistoryLoading(false);
      }
    },
    [push, t],
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 256 * 1024) {
      setPayloadError(t("reviewsFileTooLarge"));
      payloadRef.current?.focus();
      e.target.value = "";
      return;
    }
    try {
      const text = await file.text();
      const obj = asRecord(JSON.parse(text));
      if (!obj) {
        setPayloadError(t("reviewsJsonObjectRequired"));
        payloadRef.current?.focus();
      } else {
        setPayloadText(JSON.stringify(obj, null, 2));
        setPayloadError("");
        setFormNotice("");
        if ("methodology_id" in obj) setKind("methodology");
        else if ("assessment" in obj && "instrument" in obj) setKind("asset");
        else if ("policy" in obj && "account_id" in obj) setKind("policy");
      }
    } catch {
      setPayloadError(t("reviewsJsonInvalid"));
      payloadRef.current?.focus();
    } finally {
      e.target.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isReviewer || submitting) return;
    setPayloadError("");
    setAttestError("");
    setFormNotice("");

    let parsedObj: Record<string, unknown> | null = null;
    try {
      const raw = JSON.parse(payloadText.trim());
      parsedObj = asRecord(raw);
      if (!parsedObj) {
        setPayloadError(t("reviewsJsonObjectRequired"));
        payloadRef.current?.focus();
        return;
      }
    } catch {
      setPayloadError(t("reviewsJsonInvalid"));
      payloadRef.current?.focus();
      return;
    }

    if (!attested) {
      setAttestError(t("reviewsAttestRequired"));
      attestRef.current?.focus();
      return;
    }

    const derived = buildPreview(kind, parsedObj);
    setSubmitting(true);
    try {
      await apiRequest(ENDPOINT_MAP[kind], {
        method: "POST",
        csrf,
        body: parsedObj,
      });
      push(t("reviewsSubmitted"), "pine");
      setAttested(false);
      if (derived.scope) {
        setHistoryKind(kind);
        setHistoryScope(derived.scope);
        await loadHistory(kind, derived.scope);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fieldIssues.length > 0) {
          setPayloadError(
            err.fieldIssues.map((i) => `${i.field}: ${i.message}`).join(" · "),
          );
          payloadRef.current?.focus();
        } else {
          setFormNotice(err.message);
        }
        push(err.message, "crimson");
      } else {
        setFormNotice(t("actionFailed"));
        push(t("actionFailed"), "crimson");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        title={t("reviewsTitle")}
        lead={t("reviewsLead")}
        actions={
          <>
            <StatusPill tone={isReviewer ? "pine" : "neutral"}>
              {isReviewer ? t("reviewsRoleActive") : t("reviewsRoleReadOnly")}
            </StatusPill>
            <Link href="/paper/" className="btn">
              {t("reviewsPaperLinkLabel")}
            </Link>
          </>
        }
      />

      {!isReviewer ? (
        <div className="safety-banner" role="note">
          <IconAlert />
          <span>{t("reviewsReadOnlyNotice")}</span>
        </div>
      ) : null}

      <section className="card">
        <div className="card-head">
          <h2>{t("reviewsSubmitTitle")}</h2>
        </div>

        <form className="form-stack" onSubmit={handleSubmit} noValidate>
          <div className="form-grid-2">
            <Field id="review-kind" label={t("reviewsKindLabel")}>
              <select
                id="review-kind"
                className="select"
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value as ReviewEndpointKind);
                  setPayloadError("");
                  setFormNotice("");
                }}
              >
                <option value="asset">{t("reviewsKindAsset")}</option>
                <option value="methodology">{t("reviewsKindMethodology")}</option>
                <option value="policy">{t("reviewsKindPolicy")}</option>
              </select>
            </Field>

            <Field
              id="review-file"
              label={t("reviewsUploadLabel")}
              hint={t("reviewsUploadHint")}
            >
              <input
                id="review-file"
                type="file"
                accept=".json,application/json"
                className="input"
                aria-describedby="review-file-hint"
                onChange={(e) => void handleFileChange(e)}
              />
            </Field>
          </div>

          <Field
            id="review-json"
            label={t("reviewsJsonLabel")}
            hint={t("reviewsJsonHint")}
            error={payloadError}
          >
            <textarea
              ref={payloadRef}
              id="review-json"
              rows={11}
              className="textarea mono"
              dir="ltr"
              value={payloadText}
              aria-invalid={Boolean(payloadError)}
              aria-describedby={payloadError ? "review-json-error" : "review-json-hint"}
              onChange={(e) => {
                setPayloadText(e.target.value);
                if (payloadError) setPayloadError("");
                if (formNotice) setFormNotice("");
              }}
              placeholder='{"record_id": "...", ...}'
            />
          </Field>

          <div className="card" style={{ marginBlock: 0 }}>
            <h3 style={{ marginTop: 0 }}>{t("reviewsPreviewTitle")}</h3>
            {preview ? (
              <div className="kv-list">
                <div className="kv-row">
                  <span className="kv-key">{t("reviewsPreviewRecordId")}</span>
                  <span className="kv-val mono">{preview.recordId || "—"}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">{t("reviewsPreviewScope")}</span>
                  <span className="kv-val mono">{preview.scope || "—"}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">{t("reviewsPreviewStatus")}</span>
                  <span className="kv-val">
                    {preview.status ? (
                      <StatusPill tone={statusTone(preview.status)}>{preview.status}</StatusPill>
                    ) : (
                      "—"
                    )}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">{t("reviewsPreviewExpiry")}</span>
                  <span className="kv-val mono">
                    {preview.expiresAt ? formatDateTime(preview.expiresAt, lang) : "—"}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-key">{t("reviewsPreviewSha")}</span>
                  <span className="kv-val mono">
                    {preview.documentSha ? shortHash(preview.documentSha) : "—"}
                  </span>
                </div>
                {preview.flags.length > 0 ? (
                  <div className="kv-row">
                    <span className="kv-key">{t("reviewsPreviewFlags")}</span>
                    <span className="kv-val mono">{preview.flags.join(" · ")}</span>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="field-hint" style={{ margin: 0 }}>
                {t("reviewsPreviewEmpty")}
              </p>
            )}
          </div>

          <div className="field">
            <label htmlFor="review-attest" className="checkbox-row">
              <input
                ref={attestRef}
                id="review-attest"
                type="checkbox"
                checked={attested}
                disabled={!isReviewer}
                aria-invalid={Boolean(attestError)}
                aria-describedby={attestError ? "review-attest-error" : undefined}
                onChange={(e) => {
                  setAttested(e.target.checked);
                  if (attestError) setAttestError("");
                }}
              />
              <span>{t("reviewsAttestLabel")}</span>
            </label>
            {attestError ? (
              <span id="review-attest-error" className="field-error" role="alert">
                {attestError}
              </span>
            ) : null}
          </div>

          <div className="btn-row">
            <button
              type="submit"
              className="btn btn-primary"
              aria-disabled={!isReviewer || submitting}
            >
              {submitting ? t("reviewsSubmitting") : t("reviewsSubmitBtn")}
            </button>
            {formNotice ? (
              <span className="field-error" role="alert">
                {formNotice}
              </span>
            ) : null}
          </div>
        </form>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>{t("reviewsHistoryTitle")}</h2>
        </div>

        <form
          className="form-grid-2"
          style={{ marginBottom: 16, alignItems: "end" }}
          onSubmit={(e) => {
            e.preventDefault();
            void loadHistory(historyKind, historyScope);
          }}
          noValidate
        >
          <Field id="history-kind" label={t("reviewsHistoryKind")}>
            <select
              id="history-kind"
              className="select"
              value={historyKind}
              onChange={(e) => setHistoryKind(e.target.value as HistoryKind)}
            >
              {HISTORY_KINDS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </Field>

          <Field
            id="history-scope"
            label={t("reviewsHistoryScope")}
            error={historyScopeError}
          >
            <div className="btn-row" style={{ flexWrap: "nowrap" }}>
              <input
                ref={scopeRef}
                id="history-scope"
                type="text"
                className="input mono"
                dir="ltr"
                style={{ minWidth: 0, flex: 1 }}
                value={historyScope}
                placeholder={t("reviewsHistoryScopePlaceholder")}
                aria-invalid={Boolean(historyScopeError)}
                aria-describedby={historyScopeError ? "history-scope-error" : undefined}
                onChange={(e) => {
                  setHistoryScope(e.target.value);
                  if (historyScopeError) setHistoryScopeError("");
                }}
              />
              <button
                type="submit"
                className="btn"
                style={{ flexShrink: 0 }}
                aria-disabled={historyLoading}
              >
                <IconRefresh />
                <span>{t("reviewsHistoryLoad")}</span>
              </button>
            </div>
          </Field>
        </form>

        {historyItems.length > 0 ? (
          <div className="table-scroll">
            <table className="ledger">
              <thead>
                <tr>
                  <th>{t("reviewsColRecord")}</th>
                  <th>{t("reviewsColStatus")}</th>
                  <th>{t("reviewsColActor")}</th>
                  <th>{t("reviewsColEffective")}</th>
                  <th>{t("reviewsColExpires")}</th>
                  <th>{t("reviewsColHash")}</th>
                </tr>
              </thead>
              <tbody>
                {historyItems.map((item) => {
                  const st = extractRevisionStatus(item);
                  return (
                    <tr key={`${item.record_id}-${item.request_sha256}`}>
                      <td className="mono">{item.record_id}</td>
                      <td>
                        <StatusPill tone={statusTone(st)}>{st}</StatusPill>
                      </td>
                      <td className="mono">{item.actor}</td>
                      <td className="mono">{formatDateTime(item.effective_at, lang)}</td>
                      <td className="mono">
                        {item.expires_at ? formatDateTime(item.expires_at, lang) : "—"}
                      </td>
                      <td className="mono">
                        {shortHash(item.request_sha256)}{" "}
                        <CopyButton value={item.request_sha256} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title={t("reviewsHistoryEmptyTitle")}
            body={historyLoaded ? t("reviewsHistoryEmptyTitle") : t("reviewsHistoryEmptyBody")}
          />
        )}
      </section>
    </>
  );
}
