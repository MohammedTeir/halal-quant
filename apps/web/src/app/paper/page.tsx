"use client";

import React, { useCallback, useEffect, useState } from "react";
import { IconRefresh } from "@/components/Icons";
import { useAuth, useI18n, useToast } from "@/components/Providers";
import {
  CopyButton,
  EmptyState,
  Field,
  PageHeader,
  StatusPill,
  formatCurrency,
  formatNumber,
  shortHash,
  statusTone,
} from "@/components/Ui";
import { ApiError, apiRequest } from "@/lib/api";
import type { PaperAccountDetail, PaperAccountsResponse, PaperRun } from "@/lib/types";

const cmd = () => `ui:${crypto.randomUUID()}`;

export default function PaperPage() {
  const { lang, t } = useI18n();
  const { user, csrf } = useAuth();
  const { push } = useToast();

  const [list, setList] = useState<PaperAccountsResponse | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<PaperAccountDetail | null>(null);
  const [runs, setRuns] = useState<PaperRun[]>([]);
  const [loading, setLoading] = useState(true);

  // Create account form
  const [newAccId, setNewAccId] = useState("");
  const [newCash, setNewCash] = useState("100000");
  const [newSymbol, setNewSymbol] = useState("");
  const [newSector, setNewSector] = useState("");
  const [newAsset, setNewAsset] = useState<"stock" | "etf">("stock");
  const [newMode, setNewMode] = useState<"synthetic" | "forward">("synthetic");
  const [newMethod, setNewMethod] = useState("");
  const [createErr, setCreateErr] = useState<Record<string, string>>({});

  // Order form
  const [ordSymbol, setOrdSymbol] = useState("");
  const [ordSide, setOrdSide] = useState<"BUY" | "SELL">("BUY");
  const [ordQty, setOrdQty] = useState("1");
  const [ordStop, setOrdStop] = useState("");
  const [ordDecision, setOrdDecision] = useState("");
  const [ordErr, setOrdErr] = useState<Record<string, string>>({});

  // Quote form (synthetic)
  const [qSymbol, setQSymbol] = useState("");
  const [qBid, setQBid] = useState("");
  const [qAsk, setQAsk] = useState("");
  const [qSize, setQSize] = useState("100");
  const [qErr, setQErr] = useState<Record<string, string>>({});

  // Halt / liquidate reason
  const [reason, setReason] = useState("");
  const [reasonErr, setReasonErr] = useState("");

  // Protocol JSON
  const [protocolText, setProtocolText] = useState("");
  const [protocolErr, setProtocolErr] = useState("");

  // Review state per run
  const [reviewNote, setReviewNote] = useState("");
  const [reviewDecision, setReviewDecision] = useState<"" | "approve" | "reject">("");
  const [reviewExpiry, setReviewExpiry] = useState(
    new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10),
  );

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const [accRes, runRes] = await Promise.all([
        apiRequest<PaperAccountsResponse>("/api/v1/paper/accounts"),
        apiRequest<{ items: PaperRun[] }>("/api/v1/paper/runs"),
      ]);
      setList(accRes);
      setRuns(runRes.items);
      setSelectedId((prev) =>
        prev && accRes.items.some((a) => a.account_id === prev)
          ? prev
          : accRes.items[0]?.account_id || "",
      );
    } catch {
      push(t("actionFailed"), "crimson");
    } finally {
      setLoading(false);
    }
  }, [push, t]);

  const loadDetail = useCallback(
    async (id: string) => {
      if (!id) {
        setDetail(null);
        return;
      }
      try {
        setDetail(
          await apiRequest<PaperAccountDetail>(`/api/v1/paper/accounts/${encodeURIComponent(id)}`),
        );
      } catch {
        push(t("actionFailed"), "crimson");
      }
    },
    [push, t],
  );

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    void loadDetail(selectedId);
  }, [loadDetail, selectedId]);

  const isOperator = user?.role === "operator";
  const isReviewer = user?.role === "reviewer";
  const basePath = selectedId ? `/api/v1/paper/accounts/${encodeURIComponent(selectedId)}` : "";

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!newAccId.trim()) errs.newAccId = t("requiredField");
    if (!newSymbol.trim()) errs.newSymbol = t("requiredField");
    if (!newSector.trim()) errs.newSector = t("requiredField");
    setCreateErr(errs);
    if (Object.keys(errs).length) return;
    try {
      const sym = newSymbol.trim().toUpperCase();
      await apiRequest("/api/v1/paper/accounts", {
        method: "POST",
        csrf,
        body: {
          account_id: newAccId.trim(),
          initial_cash: newCash,
          mode: newMode,
          universe: { [sym]: newSector.trim() },
          asset_classes: { [sym]: newAsset },
          policy: {
            version: `paper-${crypto.randomUUID()}`,
            ...(newMethod.trim() ? { methodology: newMethod.trim() } : {}),
          },
        },
      });
      push(t("actionRecorded"), "pine");
      setNewAccId("");
      setNewSymbol("");
      await loadList();
    } catch (err) {
      push(err instanceof ApiError ? err.message : t("actionFailed"), "crimson");
    }
  };

  const handleOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    const errs: Record<string, string> = {};
    const needStop = detail.mode === "forward" || ordSide === "BUY";
    if (detail.mode === "forward" && !ordDecision.trim()) errs.ordDecision = t("requiredField");
    if (detail.mode === "synthetic" && !ordSymbol.trim()) errs.ordSymbol = t("requiredField");
    if (needStop && !ordStop.trim()) errs.ordStop = t("stopRequired");
    setOrdErr(errs);
    if (Object.keys(errs).length) return;
    try {
      const body =
        detail.mode === "forward"
          ? { decision_id: ordDecision.trim(), quantity: Number(ordQty), stop_price: ordStop }
          : {
              command_id: cmd(),
              symbol: ordSymbol.trim().toUpperCase(),
              side: ordSide,
              quantity: Number(ordQty),
              ...(ordStop.trim() ? { stop_price: ordStop } : {}),
            };
      await apiRequest(`${basePath}${detail.mode === "forward" ? "/decision-orders" : "/orders"}`, {
        method: "POST",
        csrf,
        body,
      });
      push(t("actionRecorded"), "pine");
      await loadDetail(selectedId);
    } catch (err) {
      push(err instanceof ApiError ? err.message : t("actionFailed"), "crimson");
    }
  };

  const handleQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!qSymbol.trim()) errs.qSymbol = t("requiredField");
    if (!qBid.trim()) errs.qBid = t("requiredField");
    if (!qAsk.trim()) errs.qAsk = t("requiredField");
    setQErr(errs);
    if (Object.keys(errs).length) return;
    try {
      await apiRequest(`${basePath}/quotes`, {
        method: "POST",
        csrf,
        body: {
          command_id: cmd(),
          symbol: qSymbol.trim().toUpperCase(),
          observed_at: new Date().toISOString(),
          bid: qBid,
          ask: qAsk,
          bid_size: Number(qSize),
          ask_size: Number(qSize),
        },
      });
      push(t("actionRecorded"), "pine");
      await loadDetail(selectedId);
    } catch (err) {
      push(err instanceof ApiError ? err.message : t("actionFailed"), "crimson");
    }
  };

  const openOrders = detail?.orders.filter((o) => ["ACCEPTED", "PARTIALLY_FILLED"].includes(o.state.status)) || [];

  return (
    <>
      <PageHeader
        title={t("paperTitle")}
        lead={t("paperLead")}
        actions={
          <>
            {list ? (
              <StatusPill tone={list.enabled ? "pine" : "ochre"}>
                {list.enabled ? t("paperEnabled") : t("paperDisabled")}
              </StatusPill>
            ) : null}
            <button
              type="button"
              className="btn"
              aria-disabled={loading}
              onClick={() => !loading && void loadList()}
            >
              <IconRefresh />
              <span>{loading ? t("refreshing") : t("refresh")}</span>
            </button>
          </>
        }
      />

      {loading && !list ? (
        <div className="skeleton" style={{ height: 220 }} />
      ) : list && list.items.length > 0 ? (
        <>
          <section className="card">
            <div className="card-head">
              <div className="btn-row">
                <label htmlFor="paper-account-select" className="field-label">
                  {t("paperAccount")}
                </label>
                <select
                  id="paper-account-select"
                  className="select"
                  style={{ width: "auto", minWidth: 200 }}
                  value={selectedId}
                  onChange={(e) => setSelectedId(e.target.value)}
                >
                  {list.items.map((a) => (
                    <option key={a.account_id} value={a.account_id}>
                      {a.account_id}
                    </option>
                  ))}
                </select>
              </div>
              {detail ? (
                <div className="btn-row">
                  <StatusPill tone="blue">
                    {detail.mode === "forward" ? t("modeForward") : t("modeSynthetic")}
                  </StatusPill>
                  <StatusPill tone={detail.reconciliation.status === "MATCH" ? "pine" : "crimson"}>
                    {detail.reconciliation.status === "MATCH" ? t("ledgerMatch") : t("ledgerDrift")}
                  </StatusPill>
                  <StatusPill tone={detail.state.halted ? "crimson" : "pine"}>
                    {detail.state.halted ? t("halted") : t("active")}
                  </StatusPill>
                </div>
              ) : null}
            </div>

            {detail ? (
              <div className="kpi-grid kpi-grid-3">
                <article className="kpi-card">
                  <span className="kpi-label">{t("simCash")}</span>
                  <strong className="kpi-value mono">{formatCurrency(detail.state.cash, lang)}</strong>
                </article>
                <article className="kpi-card">
                  <span className="kpi-label">{t("simAvailable")}</span>
                  <strong className="kpi-value mono">{formatCurrency(detail.available_cash, lang)}</strong>
                </article>
                <article className="kpi-card">
                  <span className="kpi-label">{t("simReserved")}</span>
                  <strong className="kpi-value mono">{formatCurrency(detail.reserved_cash, lang)}</strong>
                </article>
                <article className="kpi-card">
                  <span className="kpi-label">{t("simEquity")}</span>
                  <strong className="kpi-value mono">{formatCurrency(detail.equity, lang)}</strong>
                </article>
                <article className="kpi-card">
                  <span className="kpi-label">{t("simRealized")}</span>
                  <strong className="kpi-value mono">{formatCurrency(detail.state.realized, lang)}</strong>
                </article>
                <article className="kpi-card">
                  <span className="kpi-label">{t("simFees")}</span>
                  <strong className="kpi-value mono">{formatCurrency(detail.state.fees, lang)}</strong>
                </article>
              </div>
            ) : (
              <div className="skeleton" style={{ height: 140 }} />
            )}
          </section>

          {detail ? (
            <div className="equal-col">
              <section className="card">
                <div className="card-head">
                  <h2>{t("simPositions")}</h2>
                </div>
                {Object.keys(detail.state.positions).length === 0 ? (
                  <EmptyState title={t("emptySimPositionsTitle")} body={t("emptySimPositionsBody")} />
                ) : (
                  <div className="table-scroll">
                    <table className="ledger">
                      <thead>
                        <tr>
                          <th>{t("colAsset")}</th>
                          <th className="num-col">{t("colQuantity")}</th>
                          <th className="num-col">{t("colCost")}</th>
                          <th className="num-col">{t("colStop")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(detail.state.positions).map(([sym, p]) => (
                          <tr key={sym}>
                            <td className="mono">{sym}</td>
                            <td className="num-col mono">{formatNumber(p.quantity, lang)}</td>
                            <td className="num-col mono">{formatCurrency(p.cost, lang)}</td>
                            <td className="num-col mono">{p.stop ? formatCurrency(p.stop, lang) : "N/A"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="card">
                <div className="card-head">
                  <h2>{t("simOrders")}</h2>
                </div>
                {detail.orders.length === 0 ? (
                  <EmptyState title={t("emptySimOrdersTitle")} body={t("emptySimOrdersBody")} />
                ) : (
                  <div className="table-scroll">
                    <table className="ledger">
                      <thead>
                        <tr>
                          <th>{t("colAsset")}</th>
                          <th>{t("colSide")}</th>
                          <th>{t("colStatus")}</th>
                          <th className="num-col">{t("colFilled")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.orders.map((o) => (
                          <tr key={o.id}>
                            <td className="mono">{o.request.symbol}</td>
                            <td>{o.request.side}</td>
                            <td><StatusPill tone={statusTone(o.state.status)}>{o.state.status}</StatusPill></td>
                            <td className="num-col mono">
                              {formatNumber(o.state.filled, lang)} / {formatNumber(o.request.quantity, lang)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          ) : null}
        </>
      ) : (
        <section className="card">
          <EmptyState title={t("emptyPaperAccountsTitle")} body={t("emptyPaperAccountsBody")} />
        </section>
      )}

      {!isOperator ? (
        <div className="readonly-note">{t("readonlyPaperNote")}</div>
      ) : list?.enabled ? (
        <div className="workbench-grid">
          {detail ? (
            <section className="card">
              <div className="card-head">
                <h2>{t("submitOrderTitle")}</h2>
              </div>
              <form onSubmit={handleOrder} noValidate className="form-stack">
                <div className="form-grid-2">
                  {detail.mode === "forward" ? (
                    <Field id="ordDecision" label={t("decisionId")} error={ordErr.ordDecision}>
                      <input
                        id="ordDecision"
                        className="input mono"
                        value={ordDecision}
                        onChange={(e) => setOrdDecision(e.target.value)}
                        aria-invalid={Boolean(ordErr.ordDecision)}
                        aria-describedby={ordErr.ordDecision ? "ordDecision-error" : undefined}
                      />
                    </Field>
                  ) : (
                    <>
                      <Field id="ordSymbol" label={t("symbol")} error={ordErr.ordSymbol}>
                        <input
                          id="ordSymbol"
                          className="input mono"
                          value={ordSymbol}
                          onChange={(e) => setOrdSymbol(e.target.value)}
                          aria-invalid={Boolean(ordErr.ordSymbol)}
                          aria-describedby={ordErr.ordSymbol ? "ordSymbol-error" : undefined}
                        />
                      </Field>
                      <Field id="ordSide" label={t("side")}>
                        <select
                          id="ordSide"
                          className="select"
                          value={ordSide}
                          onChange={(e) => setOrdSide(e.target.value as "BUY" | "SELL")}
                        >
                          <option value="BUY">{t("buy")}</option>
                          <option value="SELL">{t("sell")}</option>
                        </select>
                      </Field>
                    </>
                  )}
                  <Field id="ordQty" label={t("quantity")}>
                    <input
                      id="ordQty"
                      type="number"
                      step="1"
                      min="1"
                      className="input mono"
                      value={ordQty}
                      onChange={(e) => setOrdQty(e.target.value)}
                    />
                  </Field>
                  <Field id="ordStop" label={t("stopPrice")} hint={t("stopHint")} error={ordErr.ordStop}>
                    <input
                      id="ordStop"
                      type="number"
                      step="any"
                      className="input mono"
                      value={ordStop}
                      onChange={(e) => setOrdStop(e.target.value)}
                      aria-invalid={Boolean(ordErr.ordStop)}
                      aria-describedby={ordErr.ordStop ? "ordStop-error" : "ordStop-hint"}
                    />
                  </Field>
                </div>
                <div className="form-submit-row">
                  <button type="submit" className="btn btn-primary">{t("submitOrderTitle")}</button>
                </div>
              </form>
            </section>
          ) : null}

          {detail && detail.mode === "synthetic" ? (
            <section className="card">
              <div className="card-head">
                <h2>{t("quoteTitle")}</h2>
              </div>
              <form onSubmit={handleQuote} noValidate className="form-stack">
                <div className="form-grid-2">
                  <Field id="qSymbol" label={t("symbol")} error={qErr.qSymbol}>
                    <input id="qSymbol" className="input mono" value={qSymbol} onChange={(e) => setQSymbol(e.target.value)} />
                  </Field>
                  <Field id="qSize" label={t("availableSize")}>
                    <input id="qSize" type="number" step="1" className="input mono" value={qSize} onChange={(e) => setQSize(e.target.value)} />
                  </Field>
                  <Field id="qBid" label={t("bid")} error={qErr.qBid}>
                    <input id="qBid" type="number" step="any" className="input mono" value={qBid} onChange={(e) => setQBid(e.target.value)} />
                  </Field>
                  <Field id="qAsk" label={t("ask")} error={qErr.qAsk}>
                    <input id="qAsk" type="number" step="any" className="input mono" value={qAsk} onChange={(e) => setQAsk(e.target.value)} />
                  </Field>
                </div>
                <div className="form-submit-row">
                  <button type="submit" className="btn">{t("quoteTitle")}</button>
                </div>
              </form>
            </section>
          ) : null}

          {detail ? (
            <section className="card">
              <div className="card-head">
                <h2>{t("controlsTitle")}</h2>
              </div>
              <div className="form-stack">
                <Field id="haltReason" label={t("reason")} error={reasonErr}>
                  <input
                    id="haltReason"
                    className="input"
                    value={reason}
                    onChange={(e) => {
                      setReason(e.target.value);
                      if (reasonErr) setReasonErr("");
                    }}
                    aria-invalid={Boolean(reasonErr)}
                    aria-describedby={reasonErr ? "haltReason-error" : undefined}
                  />
                </Field>
                <div className="btn-row">
                  <button
                    type="button"
                    className={detail.state.halted ? "btn btn-primary" : "btn btn-danger"}
                    onClick={async () => {
                      if (reason.trim().length < 5) {
                        setReasonErr(t("reasonMinLength"));
                        return;
                      }
                      try {
                        await apiRequest(`${basePath}/halt`, {
                          method: "POST",
                          csrf,
                          body: { command_id: cmd(), engaged: !detail.state.halted, reason: reason.trim() },
                        });
                        push(t("actionRecorded"), "pine");
                        await loadDetail(selectedId);
                      } catch {
                        push(t("actionFailed"), "crimson");
                      }
                    }}
                  >
                    {detail.state.halted ? t("resumeEntries") : t("haltEntries")}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={async () => {
                      try {
                        await apiRequest(`${basePath}/tick`, {
                          method: "POST",
                          csrf,
                          body: { command_id: cmd() },
                        });
                        push(t("actionRecorded"), "pine");
                        await loadDetail(selectedId);
                      } catch {
                        push(t("actionFailed"), "crimson");
                      }
                    }}
                  >
                    {t("processTick")}
                  </button>
                  {detail.mode === "forward" ? (
                    <button
                      type="button"
                      className="btn btn-danger-outline"
                      onClick={async () => {
                        if (reason.trim().length < 5) {
                          setReasonErr(t("reasonMinLength"));
                          return;
                        }
                        try {
                          await apiRequest(`${basePath}/liquidate`, {
                            method: "POST",
                            csrf,
                            body: { command_id: cmd(), reason: reason.trim() },
                          });
                          push(t("actionRecorded"), "pine");
                          await loadDetail(selectedId);
                        } catch {
                          push(t("actionFailed"), "crimson");
                        }
                      }}
                    >
                      {t("liquidateOwned")}
                    </button>
                  ) : null}
                </div>
                {openOrders.length > 0 ? (
                  <div className="btn-row" style={{ paddingTop: 6 }}>
                    {openOrders.map((o) => {
                      const q = detail.quotes?.find((item) => item.symbol === o.request.symbol);
                      return (
                        <React.Fragment key={o.id}>
                          {detail.mode === "synthetic" && q ? (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={async () => {
                                try {
                                  await apiRequest(`${basePath}/fills`, {
                                    method: "POST",
                                    csrf,
                                    body: { command_id: cmd(), order_id: o.id, quote_id: q.quote_id },
                                  });
                                  push(t("actionRecorded"), "pine");
                                  await loadDetail(selectedId);
                                } catch {
                                  push(t("actionFailed"), "crimson");
                                }
                              }}
                            >
                              {t("matchQuote")} ({o.request.symbol})
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="btn btn-danger-outline btn-sm"
                            onClick={async () => {
                              try {
                                await apiRequest(`${basePath}/cancel`, {
                                  method: "POST",
                                  csrf,
                                  body: { command_id: cmd(), order_id: o.id },
                                });
                                push(t("actionRecorded"), "pine");
                                await loadDetail(selectedId);
                              } catch {
                                push(t("actionFailed"), "crimson");
                              }
                            }}
                          >
                            {t("cancelOrder")} ({o.request.symbol})
                          </button>
                        </React.Fragment>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}

          <section className="card">
            <div className="card-head">
              <h2>{t("createAccountTitle")}</h2>
            </div>
            <form onSubmit={handleCreate} noValidate className="form-stack">
              <div className="form-grid-2">
                <Field id="newAccId" label={t("accountId")} error={createErr.newAccId}>
                  <input id="newAccId" className="input mono" value={newAccId} onChange={(e) => setNewAccId(e.target.value)} />
                </Field>
                <Field id="newCash" label={t("initialCash")}>
                  <input id="newCash" type="number" step="any" className="input mono" value={newCash} onChange={(e) => setNewCash(e.target.value)} />
                </Field>
                <Field id="newSymbol" label={t("symbol")} error={createErr.newSymbol}>
                  <input id="newSymbol" className="input mono" value={newSymbol} onChange={(e) => setNewSymbol(e.target.value)} />
                </Field>
                <Field id="newSector" label={t("sector")} error={createErr.newSector}>
                  <input id="newSector" className="input" value={newSector} onChange={(e) => setNewSector(e.target.value)} />
                </Field>
                <Field id="newAsset" label={t("assetClass")}>
                  <select id="newAsset" className="select" value={newAsset} onChange={(e) => setNewAsset(e.target.value as "stock" | "etf")}>
                    <option value="stock">{t("stock")}</option>
                    <option value="etf">{t("etf")}</option>
                  </select>
                </Field>
                <Field id="newMode" label={t("paperMode")}>
                  <select id="newMode" className="select" value={newMode} onChange={(e) => setNewMode(e.target.value as "synthetic" | "forward")}>
                    <option value="synthetic">{t("modeSynthetic")}</option>
                    {list.forward_enabled ? <option value="forward">{t("modeForward")}</option> : null}
                  </select>
                </Field>
              </div>
              <Field id="newMethod" label={t("methodologyId")} hint={t("methodologyHint")}>
                <input id="newMethod" className="input mono" value={newMethod} onChange={(e) => setNewMethod(e.target.value)} />
              </Field>
              <div className="form-submit-row">
                <button type="submit" className="btn">{t("createAccountTitle")}</button>
              </div>
            </form>
          </section>
        </div>
      ) : null}

      <section className="card">
        <div className="card-head">
          <h2>{t("forwardCampaigns")}</h2>
          <StatusPill tone="neutral">{runs.length}</StatusPill>
        </div>
        {runs.length === 0 ? (
          <EmptyState title={t("emptyRunsTitle")} body={t("emptyRunsBody")} />
        ) : (
          <div className="form-stack">
            {runs.map((run) => (
              <div key={run.run_id} className="card" style={{ background: "var(--surface-subtle)" }}>
                <div className="kv-row" style={{ paddingTop: 0 }}>
                  <span className="kv-key mono" style={{ fontWeight: 600 }}>{run.run_id}</span>
                  <div className="btn-row">
                    <StatusPill tone={statusTone(run.state.status)}>{run.state.status}</StatusPill>
                    <span className="hash-chip mono">
                      {shortHash(run.protocol_sha256)}
                      <CopyButton value={run.protocol_sha256} />
                    </span>
                  </div>
                </div>
                {isReviewer && ["PENDING_REVIEW", "APPROVED", "RUNNING", "PAUSED"].includes(run.state.status) ? (
                  <div className="form-stack" style={{ marginTop: 14 }}>
                    <div className="form-grid-2">
                      <Field id={`dec-${run.run_id}`} label={t("reviewDecision")}>
                        <select
                          id={`dec-${run.run_id}`}
                          className="select"
                          value={reviewDecision}
                          onChange={(e) => setReviewDecision(e.target.value as "" | "approve" | "reject")}
                        >
                          <option value="">{t("chooseDecision")}</option>
                          <option value="approve">{t("approvePaper")}</option>
                          <option value="reject">{t("rejectPaper")}</option>
                        </select>
                      </Field>
                      <Field id={`exp-${run.run_id}`} label={t("reviewExpiry")}>
                        <input
                          id={`exp-${run.run_id}`}
                          type="date"
                          className="input mono"
                          value={reviewExpiry}
                          onChange={(e) => setReviewExpiry(e.target.value)}
                        />
                      </Field>
                    </div>
                    <Field id={`note-${run.run_id}`} label={t("reviewNote")}>
                      <input
                        id={`note-${run.run_id}`}
                        className="input"
                        value={reviewNote}
                        onChange={(e) => setReviewNote(e.target.value)}
                      />
                    </Field>
                    <div className="btn-row">
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={async () => {
                          if (!reviewDecision) {
                            push(t("chooseDecision"), "ochre");
                            return;
                          }
                          try {
                            await apiRequest(`/api/v1/paper/runs/${encodeURIComponent(run.run_id)}/review`, {
                              method: "POST",
                              csrf,
                              body: {
                                protocol_sha256: run.protocol_sha256,
                                approved: reviewDecision === "approve",
                                expires_at: new Date(`${reviewExpiry}T23:59:59Z`).toISOString(),
                                note: reviewNote,
                              },
                            });
                            push(t("actionRecorded"), "pine");
                            await loadList();
                          } catch {
                            push(t("actionFailed"), "crimson");
                          }
                        }}
                      >
                        {t("reviewRun")}
                      </button>
                    </div>
                  </div>
                ) : null}
                {isOperator && list?.forward_enabled ? (
                  <div className="btn-row" style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      className="btn"
                      onClick={async () => {
                        try {
                          await apiRequest(`/api/v1/paper/runs/${encodeURIComponent(run.run_id)}/finalize`, {
                            method: "POST",
                            csrf,
                            body: {},
                          });
                          push(t("actionRecorded"), "pine");
                          await loadList();
                        } catch {
                          push(t("actionFailed"), "crimson");
                        }
                      }}
                    >
                      {t("finalizeRun")}
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}

        {isOperator && detail?.mode === "forward" && list?.forward_enabled ? (
          <details className="disclosure" style={{ marginTop: 16 }}>
            <summary>{t("proposeProtocol")}</summary>
            <div className="disclosure-body">
              <div className="form-stack">
                <Field id="protocolJson" label={t("protocolJson")} error={protocolErr}>
                  <textarea
                    id="protocolJson"
                    className="textarea"
                    value={protocolText}
                    onChange={(e) => {
                      setProtocolText(e.target.value);
                      if (protocolErr) setProtocolErr("");
                    }}
                  />
                </Field>
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={async () => {
                      try {
                        const parsed = JSON.parse(protocolText) as { account_id?: string };
                        if (parsed.account_id !== detail.account_id) {
                          setProtocolErr(t("accountMismatch"));
                          return;
                        }
                        await apiRequest("/api/v1/paper/runs", { method: "POST", csrf, body: parsed });
                        push(t("actionRecorded"), "pine");
                        await loadList();
                      } catch {
                        setProtocolErr(t("invalidJson"));
                      }
                    }}
                  >
                    {t("proposeProtocol")}
                  </button>
                </div>
              </div>
            </div>
          </details>
        ) : null}
      </section>
    </>
  );
}
