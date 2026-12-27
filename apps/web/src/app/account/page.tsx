"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IconRefresh } from "@/components/Icons";
import { useAuth, useI18n, useToast } from "@/components/Providers";
import {
  CopyButton,
  EmptyState,
  Field,
  PageHeader,
  StatusPill,
  formatDateTime,
  formatNumber,
  statusTone,
} from "@/components/Ui";
import { ApiError, apiRequest } from "@/lib/api";
import { roleLabel } from "@/lib/i18n";
import type { DeliveryItem, Language, SessionItem, TelegramDestination, WorkerStatus } from "@/lib/types";

function DestinationCard({
  dest,
  onSave,
  onUnlink,
}: {
  dest: TelegramDestination;
  onSave: (id: string, body: { enabled: boolean; language: Language; kinds: Array<"signal" | "decision" | "risk_stop"> }) => Promise<void>;
  onUnlink: (id: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const [enabled, setEnabled] = useState(dest.enabled);
  const [language, setLanguage] = useState<Language>(dest.language);
  const [kinds, setKinds] = useState<Array<"signal" | "decision" | "risk_stop">>(dest.kinds);
  const [busy, setBusy] = useState(false);

  const toggleKind = (kind: "signal" | "decision" | "risk_stop") => {
    setKinds((prev) => (prev.includes(kind) ? prev.filter((k) => k !== kind) : [...prev, kind]));
  };

  return (
    <div className="card" style={{ background: "var(--surface-subtle)" }}>
      <div className="kv-row" style={{ paddingTop: 0 }}>
        <span className="kv-key mono">{dest.chat_id}</span>
        <StatusPill tone={dest.enabled ? "pine" : "neutral"}>
          {dest.enabled ? t("enabled") : t("disabledState")}
        </StatusPill>
      </div>
      <div className="btn-row" style={{ marginTop: 10 }}>
        <label className="checkbox-row">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          <span>{t("enabled")}</span>
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={kinds.includes("signal")}
            onChange={() => toggleKind("signal")}
          />
          <span>{t("kindSignal")}</span>
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={kinds.includes("decision")}
            onChange={() => toggleKind("decision")}
          />
          <span>{t("kindDecision")}</span>
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={kinds.includes("risk_stop")}
            onChange={() => toggleKind("risk_stop")}
          />
          <span>{t("kindRiskStop")}</span>
        </label>
        <select
          className="lang-select"
          aria-label={t("languageLabel")}
          value={language}
          onChange={(e) => setLanguage(e.target.value === "ar" ? "ar" : "en")}
        >
          <option value="en">English</option>
          <option value="ar">العربية</option>
        </select>
      </div>
      <div className="btn-row" style={{ marginTop: 12 }}>
        <button
          type="button"
          className="btn btn-primary"
          aria-disabled={busy}
          onClick={async () => {
            if (busy) return;
            setBusy(true);
            try {
              await onSave(dest.id, { enabled, language, kinds });
            } finally {
              setBusy(false);
            }
          }}
        >
          {t("savePrefs")}
        </button>
        <button
          type="button"
          className="btn btn-danger-outline"
          aria-disabled={busy}
          onClick={async () => {
            if (busy) return;
            setBusy(true);
            try {
              await onUnlink(dest.id);
            } finally {
              setBusy(false);
            }
          }}
        >
          {t("unlink")}
        </button>
      </div>
    </div>
  );
}

export default function AccountPage() {
  const router = useRouter();
  const { lang, t } = useI18n();
  const { user, csrf, clearSession, logout } = useAuth();
  const { push } = useToast();

  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [destinations, setDestinations] = useState<TelegramDestination[]>([]);
  const [worker, setWorker] = useState<WorkerStatus | null>(null);
  const [deliveries, setDeliveries] = useState<DeliveryItem[]>([]);
  const [linkCode, setLinkCode] = useState("");
  const [loading, setLoading] = useState(true);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwErrors, setPwErrors] = useState<Record<string, string>>({});
  const [pwStatus, setPwStatus] = useState("");
  const [pwBusy, setPwBusy] = useState(false);

  const curRef = useRef<HTMLInputElement>(null);
  const newRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, d, w, h] = await Promise.all([
        apiRequest<{ items: SessionItem[] }>("/api/v1/auth/sessions"),
        apiRequest<{ items: TelegramDestination[] }>("/api/v1/telegram/destinations"),
        apiRequest<WorkerStatus>("/api/v1/telegram/worker-status"),
        apiRequest<{ items: DeliveryItem[] }>("/api/v1/telegram/deliveries"),
      ]);
      setSessions(s.items);
      setDestinations(d.items);
      setWorker(w);
      setDeliveries(h.items);
    } catch {
      push(t("actionFailed"), "crimson");
    } finally {
      setLoading(false);
    }
  }, [push, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const handlePasswordChange = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pwBusy) return;
    const next: Record<string, string> = {};
    if (!currentPassword) next.currentPassword = t("passwordRequired");
    if (newPassword.length < 12) next.newPassword = t("passwordTooShort");
    setPwErrors(next);
    setPwStatus("");
    if (Object.keys(next).length > 0) {
      if (next.currentPassword) curRef.current?.focus();
      else newRef.current?.focus();
      return;
    }
    setPwBusy(true);
    try {
      await apiRequest("/api/v1/auth/password", {
        method: "POST",
        csrf,
        body: { current_password: currentPassword, password: newPassword },
      });
      push(t("passwordUpdated"), "pine");
      clearSession();
      router.replace("/login/");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setPwErrors({ currentPassword: t("invalidCredentials") });
        curRef.current?.focus();
      } else {
        setPwStatus(t("actionFailed"));
      }
    } finally {
      setPwBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title={t("accountTitle")}
        lead={t("accountLead")}
        actions={
          <>
            <button
              type="button"
              className="btn"
              aria-disabled={loading}
              onClick={() => !loading && void load()}
            >
              <IconRefresh />
              <span>{loading ? t("refreshing") : t("refresh")}</span>
            </button>
            <button
              type="button"
              className="btn btn-danger-outline"
              onClick={async () => {
                await logout();
                router.replace("/login/");
              }}
            >
              {t("signOut")}
            </button>
          </>
        }
      />

      <div className="equal-col">
        <section className="card">
          <div className="card-head">
            <h2>{t("profileTitle")}</h2>
            {user ? <StatusPill tone="blue">{roleLabel(lang, user.role)}</StatusPill> : null}
          </div>
          <div className="kv-list">
            <div className="kv-row">
              <span className="kv-key">{t("email")}</span>
              <span className="kv-val mono">{user?.email || ""}</span>
            </div>
            <div className="kv-row">
              <span className="kv-key">{t("roleLabel")}</span>
              <span className="kv-val">{user ? roleLabel(lang, user.role) : ""}</span>
            </div>
            <div className="kv-row">
              <span className="kv-key">{t("securityRoadmapTitle")}</span>
              <StatusPill tone="ochre">{t("planned")}</StatusPill>
            </div>
          </div>
          <p className="field-hint" style={{ display: "block", marginTop: 12 }}>
            {t("securityRoadmapBody")}
          </p>
        </section>

        <section className="card">
          <div className="card-head">
            <h2>{t("changePasswordTitle")}</h2>
          </div>
          <form onSubmit={handlePasswordChange} noValidate className="form-stack">
            <Field id="currentPassword" label={t("currentPassword")} error={pwErrors.currentPassword}>
              <input
                ref={curRef}
                id="currentPassword"
                type="password"
                dir="ltr"
                className="input"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  if (pwErrors.currentPassword) setPwErrors((p) => ({ ...p, currentPassword: "" }));
                }}
                aria-invalid={Boolean(pwErrors.currentPassword)}
                aria-describedby={pwErrors.currentPassword ? "currentPassword-error" : undefined}
              />
            </Field>
            <Field
              id="newPassword"
              label={t("newPassword")}
              hint={t("passwordChangedNote")}
              error={pwErrors.newPassword}
            >
              <input
                ref={newRef}
                id="newPassword"
                type="password"
                dir="ltr"
                className="input"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (pwErrors.newPassword) setPwErrors((p) => ({ ...p, newPassword: "" }));
                }}
                aria-invalid={Boolean(pwErrors.newPassword)}
                aria-describedby={pwErrors.newPassword ? "newPassword-error" : "newPassword-hint"}
              />
            </Field>
            <div className="form-submit-row">
              <button type="submit" className="btn btn-primary" aria-disabled={pwBusy}>
                {pwBusy ? t("saving") : t("savePassword")}
              </button>
              {pwStatus ? (
                <span className="form-status form-status-error" role="alert">
                  {pwStatus}
                </span>
              ) : null}
            </div>
          </form>
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <h2>{t("sessionsTitle")}</h2>
          <StatusPill tone="neutral">{sessions.length}</StatusPill>
        </div>
        <div className="kv-list">
          {sessions.map((s) => (
            <div className="kv-row" key={s.id}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span className="kv-key">{lang === "ar" ? "تنتهي في" : "Expires"}</span>
                <span className="num">{formatDateTime(s.expires, lang)}</span>
                {s.current ? <StatusPill tone="pine">{t("currentSession")}</StatusPill> : null}
              </div>
              <button
                type="button"
                className="btn btn-danger-outline btn-sm"
                onClick={async () => {
                  try {
                    await apiRequest(`/api/v1/auth/sessions/${encodeURIComponent(s.id)}`, {
                      method: "DELETE",
                      csrf,
                    });
                    push(t("actionRecorded"), "pine");
                    if (s.current) {
                      clearSession();
                      router.replace("/login/");
                    } else {
                      await load();
                    }
                  } catch {
                    push(t("actionFailed"), "crimson");
                  }
                }}
              >
                {t("revoke")}
              </button>
            </div>
          ))}
        </div>
      </section>

      <div className="equal-col">
        <section className="card">
          <div className="card-head">
            <h2>{t("telegramTitle")}</h2>
          </div>
          <p className="field-hint" style={{ display: "block", marginBottom: 14 }}>
            {t("telegramHelp")}{" "}
            <code className="mono" style={{ background: "var(--surface-subtle)", border: "1px solid var(--border)", borderRadius: 4, padding: "1px 6px" }}>/link CODE</code>
          </p>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={async () => {
                try {
                  const res = await apiRequest<{ code: string }>("/api/v1/telegram/link-code", {
                    method: "POST",
                    csrf,
                  });
                  setLinkCode(res.code);
                  push(t("actionRecorded"), "pine");
                } catch {
                  push(t("actionFailed"), "crimson");
                }
              }}
            >
              {t("createLinkCode")}
            </button>
          </div>
          {linkCode ? (
            <div className="kv-row" style={{ marginTop: 14 }}>
              <span className="kv-key">{t("linkCodeCreated")}</span>
              <span className="hash-chip mono" style={{ fontWeight: 600 }}>
                {linkCode}
                <CopyButton value={linkCode} />
              </span>
            </div>
          ) : null}

          <h3 style={{ marginTop: 22 }}>{t("destinationsTitle")}</h3>
          {destinations.length === 0 ? (
            <EmptyState title={t("emptyDestinationsTitle")} body={t("emptyDestinationsBody")} />
          ) : (
            <div className="form-stack">
              {destinations.map((dest) => (
                <DestinationCard
                  key={dest.id}
                  dest={dest}
                  onSave={async (id, body) => {
                    try {
                      await apiRequest(`/api/v1/telegram/destinations/${encodeURIComponent(id)}`, {
                        method: "PATCH",
                        csrf,
                        body,
                      });
                      push(t("actionRecorded"), "pine");
                      await load();
                    } catch {
                      push(t("actionFailed"), "crimson");
                    }
                  }}
                  onUnlink={async (id) => {
                    try {
                      await apiRequest(`/api/v1/telegram/destinations/${encodeURIComponent(id)}`, {
                        method: "DELETE",
                        csrf,
                      });
                      push(t("actionRecorded"), "pine");
                      await load();
                    } catch {
                      push(t("actionFailed"), "crimson");
                    }
                  }}
                />
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <h2>{t("workerStatusTitle")}</h2>
            {worker ? (
              <StatusPill tone={statusTone(worker.state)}>
                {worker.state === "UNKNOWN"
                  ? lang === "ar"
                    ? "لم يُرصد بعد"
                    : "Not yet polled"
                  : worker.state === "RECENT"
                    ? lang === "ar"
                      ? "نشط"
                      : "Recent"
                    : worker.state === "STALE"
                      ? lang === "ar"
                        ? "متوقف"
                        : "Stale"
                      : worker.state}
              </StatusPill>
            ) : null}
          </div>
          <div className="kv-list">
            <div className="kv-row">
              <span className="kv-key">{t("colStatus")}</span>
              <span className="kv-val">
                {!worker || worker.state === "UNKNOWN"
                  ? lang === "ar"
                    ? "لم يُرصد بعد"
                    : "Not yet polled"
                  : worker.state === "RECENT"
                    ? lang === "ar"
                      ? "نشط"
                      : "Recent"
                    : worker.state === "STALE"
                      ? lang === "ar"
                        ? "متوقف"
                        : "Stale"
                      : worker.state}
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-key">{t("workerStarts")}</span>
              <span className="kv-val mono">{formatNumber(worker?.successful_starts ?? 0, lang)}</span>
            </div>
          </div>
          <p className="field-hint" style={{ display: "block", marginTop: 12 }}>
            {t("workerNote")}
          </p>

          <h3 style={{ marginTop: 22 }}>{t("deliveriesTitle")}</h3>
          {deliveries.length === 0 ? (
            <EmptyState title={t("emptyDeliveriesTitle")} body={t("emptyDeliveriesBody")} />
          ) : (
            <div className="table-scroll">
              <table className="ledger">
                <thead>
                  <tr>
                    <th>{t("colKind")}</th>
                    <th>{t("colEventKey")}</th>
                    <th>{t("colStatus")}</th>
                    <th className="num-col">{t("colAttempts")}</th>
                  </tr>
                </thead>
                <tbody>
                  {deliveries.map((d) => (
                    <tr key={d.id}>
                      <td>{d.kind}</td>
                      <td className="mono">{d.event_key}</td>
                      <td><StatusPill tone={statusTone(d.status)}>{d.status}</StatusPill></td>
                      <td className="num-col mono">{formatNumber(d.attempts, lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
