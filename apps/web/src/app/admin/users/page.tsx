"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { IconRefresh } from "@/components/Icons";
import { useAuth, useI18n, useToast } from "@/components/Providers";
import { CopyButton, Field, PageHeader, StatusPill } from "@/components/Ui";
import { ApiError, apiRequest } from "@/lib/api";
import { roleLabel } from "@/lib/i18n";
import type { Role, UserView } from "@/lib/types";

const ROLES: Role[] = ["viewer", "analyst", "broker_reader", "reviewer", "operator", "admin"];

function UserRow({
  u,
  isSelf,
  onSave,
  onToggle,
  onRecovery,
  onRevoke,
  onResetTotp,
}: {
  u: UserView;
  isSelf: boolean;
  onSave: (id: string, role: Role, enabled: boolean) => Promise<void>;
  onToggle: (id: string, role: Role, enabled: boolean) => Promise<void>;
  onRecovery: (id: string) => Promise<void>;
  onRevoke: (id: string) => Promise<void>;
  onResetTotp: (id: string) => Promise<void>;
}) {
  const { lang, t } = useI18n();
  const [role, setRole] = useState<Role>(u.role);
  const dirty = role !== u.role;
  return (
    <tr>
      <td className="mono">
        {u.email}{" "}
        {isSelf ? (
          <StatusPill tone="pine">{lang === "ar" ? "أنت" : "You"}</StatusPill>
        ) : null}
      </td>
      <td>
        <select
          className="select"
          style={{ minWidth: 160 }}
          aria-label={`${t("colRole")} ${u.email}`}
          value={role}
          onChange={(e) => setRole(e.target.value as Role)}
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {roleLabel(lang, r)}
            </option>
          ))}
        </select>
      </td>
      <td>
        <StatusPill tone={u.enabled ? "pine" : "neutral"}>
          {u.enabled ? t("activeState") : t("disabledState")}
        </StatusPill>
      </td>
      <td>
        <StatusPill tone={u.totp_enabled ? "pine" : "ochre"}>
          {u.totp_enabled ? t("totpEnabled") : t("totpNotEnrolled")}
        </StatusPill>
      </td>
      <td>
        <div className="btn-row">
          <button
            type="button"
            className={dirty ? "btn btn-primary btn-sm" : "btn btn-sm"}
            aria-disabled={!dirty}
            onClick={() => dirty && void onSave(u.id, role, u.enabled)}
          >
            {t("saveRole")}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void onRecovery(u.id)}>
            {t("issueRecovery")}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void onRevoke(u.id)}>
            {t("revokeSessions")}
          </button>
          {!isSelf && u.totp_enabled ? (
            <button
              type="button"
              className="btn btn-danger-outline btn-sm"
              onClick={() => void onResetTotp(u.id)}
            >
              {t("resetTotp")}
            </button>
          ) : null}
          {!isSelf ? (
            <button
              type="button"
              className="btn btn-danger-outline btn-sm"
              onClick={() => void onToggle(u.id, u.role, !u.enabled)}
            >
              {u.enabled ? t("disableUser") : t("enableUser")}
            </button>
          ) : null}
        </div>
      </td>
    </tr>
  );
}

export default function AdminUsersPage() {
  const { lang, t } = useI18n();
  const { user, csrf } = useAuth();
  const { push } = useToast();

  const [users, setUsers] = useState<UserView[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("viewer");
  const [emailError, setEmailError] = useState("");
  const [issuedToken, setIssuedToken] = useState("");
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (user?.role !== "admin") return;
    setLoading(true);
    try {
      const res = await apiRequest<{ items: UserView[] }>("/api/v1/admin/users");
      setUsers(res.items);
    } catch {
      push(t("actionFailed"), "crimson");
    } finally {
      setLoading(false);
    }
  }, [push, t, user?.role]);

  useEffect(() => {
    void load();
  }, [load]);

  if (user?.role !== "admin") {
    return (
      <section className="card">
        <PageHeader title={t("adminDeniedTitle")} lead={t("adminDeniedBody")} />
      </section>
    );
  }

  const handleInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!email.trim() || !email.includes("@")) {
      setEmailError(t("emailRequired"));
      emailRef.current?.focus();
      return;
    }
    setEmailError("");
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string }>("/api/v1/admin/invitations", {
        method: "POST",
        csrf,
        body: { email: email.trim(), role },
      });
      setIssuedToken(res.token);
      setEmail("");
      push(t("actionRecorded"), "pine");
      await load();
    } catch (error) {
      setEmailError(error instanceof ApiError ? error.message : t("actionFailed"));
      emailRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title={t("adminTitle")}
        lead={t("adminLead")}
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

      <section className="card">
        <div className="card-head">
          <h2>{t("inviteUserTitle")}</h2>
        </div>
        <form onSubmit={handleInvite} noValidate className="form-stack">
          <div className="form-grid-2">
            <Field id="inviteEmail" label={t("email")} error={emailError}>
              <input
                ref={emailRef}
                id="inviteEmail"
                type="email"
                dir="ltr"
                className="input"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (emailError) setEmailError("");
                }}
                aria-invalid={Boolean(emailError)}
                aria-describedby={emailError ? "inviteEmail-error" : undefined}
              />
            </Field>
            <Field id="inviteRole" label={t("colRole")}>
              <select
                id="inviteRole"
                className="select"
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {roleLabel(lang, r)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="form-submit-row">
            <button type="submit" className="btn btn-primary" aria-disabled={busy}>
              {t("sendInvite")}
            </button>
          </div>
        </form>
        {issuedToken ? (
          <div className="card" style={{ marginTop: 16, background: "var(--surface-subtle)" }}>
            <div className="kv-row" style={{ paddingTop: 0 }}>
              <span className="kv-key">{t("oneTimeLinkTitle")}</span>
              <span className="hash-chip mono" style={{ fontWeight: 600 }}>
                {issuedToken}
                <CopyButton value={issuedToken} />
              </span>
            </div>
            <p className="field-hint" style={{ display: "block", marginTop: 8 }}>
              {t("oneTimeLinkHint")}
            </p>
          </div>
        ) : null}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>{t("usersListTitle")}</h2>
          <StatusPill tone="neutral">{users.length}</StatusPill>
        </div>
        {loading ? (
          <div className="skeleton" style={{ height: 180 }} />
        ) : (
          <div className="table-scroll">
            <table className="ledger">
              <thead>
                <tr>
                  <th>{t("colEmail")}</th>
                  <th>{t("colRole")}</th>
                  <th>{t("colEnabled")}</th>
                  <th>{t("colTotp")}</th>
                  <th>{t("colAction")}</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <UserRow
                    key={u.id}
                    u={u}
                    isSelf={u.id === user.id}
                    onSave={async (id, nextRole, enabled) => {
                      try {
                        await apiRequest(`/api/v1/admin/users/${encodeURIComponent(id)}`, {
                          method: "PATCH",
                          csrf,
                          body: { role: nextRole, enabled },
                        });
                        push(t("actionRecorded"), "pine");
                        await load();
                      } catch {
                        push(t("actionFailed"), "crimson");
                      }
                    }}
                    onToggle={async (id, nextRole, enabled) => {
                      try {
                        await apiRequest(`/api/v1/admin/users/${encodeURIComponent(id)}`, {
                          method: "PATCH",
                          csrf,
                          body: { role: nextRole, enabled },
                        });
                        push(t("actionRecorded"), "pine");
                        await load();
                      } catch {
                        push(t("actionFailed"), "crimson");
                      }
                    }}
                    onRecovery={async (id) => {
                      try {
                        const res = await apiRequest<{ token: string }>(
                          `/api/v1/admin/users/${encodeURIComponent(id)}/recovery`,
                          { method: "POST", csrf },
                        );
                        setIssuedToken(res.token);
                        push(t("actionRecorded"), "pine");
                      } catch {
                        push(t("actionFailed"), "crimson");
                      }
                    }}
                    onRevoke={async (id) => {
                      try {
                        await apiRequest(`/api/v1/admin/users/${encodeURIComponent(id)}/sessions`, {
                          method: "DELETE",
                          csrf,
                        });
                        push(t("actionRecorded"), "pine");
                      } catch {
                        push(t("actionFailed"), "crimson");
                      }
                    }}
                    onResetTotp={async (id) => {
                      try {
                        await apiRequest(
                          `/api/v1/admin/users/${encodeURIComponent(id)}/totp/reset`,
                          { method: "POST", csrf },
                        );
                        push(t("totpResetDone"), "pine");
                        await load();
                      } catch {
                        push(t("actionFailed"), "crimson");
                      }
                    }}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
