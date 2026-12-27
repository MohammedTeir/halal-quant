"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth, useI18n, useToast } from "@/components/Providers";
import { RecoveryCodesPanel } from "@/components/RecoveryCodes";
import { CopyButton, Field } from "@/components/Ui";
import { ApiError, apiRequest } from "@/lib/api";
import type { LoginResponse, MeResponse, TotpConfirmResponse, TotpSetupResponse } from "@/lib/types";

export default function LoginPage() {
  const router = useRouter();
  const { t } = useI18n();
  const { setSession } = useAuth();
  const { push } = useToast();

  const [mode, setMode] = useState<"login" | "recover" | "totp" | "totp_setup" | "recovery_codes">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [challenge, setChallenge] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [setupData, setSetupData] = useState<TotpSetupResponse | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [pendingSession, setPendingSession] = useState<MeResponse | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const tokenRef = useRef<HTMLInputElement>(null);
  const newPassRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const linkToken = params.get("token");
    if (linkToken) {
      setToken(linkToken);
      setMode("recover");
    }
  }, []);

  const focusFirst = (errs: Record<string, string>) => {
    const order: Array<[string, React.RefObject<HTMLInputElement | null>]> =
      mode === "login"
        ? [
            ["email", emailRef],
            ["password", passwordRef],
          ]
        : [
            ["token", tokenRef],
            ["newPassword", newPassRef],
          ];
    for (const [key, ref] of order) {
      if (errs[key]) {
        ref.current?.focus();
        break;
      }
    }
  };

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const next: Record<string, string> = {};
    if (!email.trim() || !email.includes("@")) next.email = t("emailRequired");
    if (!password) next.password = t("passwordRequired");
    setErrors(next);
    setFormError("");
    if (Object.keys(next).length > 0) {
      focusFirst(next);
      return;
    }
    setBusy(true);
    try {
      const data = await apiRequest<LoginResponse>("/api/v1/auth/login", {
        method: "POST",
        body: { email: email.trim(), password },
      });
      if ("requires_totp" in data && data.requires_totp) {
        setChallenge(data.challenge);
        setPassword("");
        setTotpCode("");
        setMode("totp");
        requestAnimationFrame(() => codeRef.current?.focus());
        return;
      }
      if ("requires_totp_setup" in data && data.requires_totp_setup) {
        setChallenge(data.challenge);
        setPassword("");
        setTotpCode("");
        const setup = await apiRequest<TotpSetupResponse>("/api/v1/auth/totp/setup", {
          method: "POST",
          body: { challenge: data.challenge },
        });
        setSetupData(setup);
        setMode("totp_setup");
        requestAnimationFrame(() => codeRef.current?.focus());
        return;
      }
      setSession(data as MeResponse);
      router.replace("/");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setErrors({ password: t("invalidCredentials") });
        setFormError(t("invalidCredentials"));
        passwordRef.current?.focus();
      } else if (error instanceof ApiError && error.status === 429) {
        setFormError(t("rateLimited"));
      } else if (error instanceof ApiError && error.status === 503) {
        setFormError(t("totpKeyMissing"));
      } else {
        setFormError(error instanceof ApiError ? error.message : t("actionFailed"));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleTotpVerify = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!totpCode.trim()) {
      setErrors({ totpCode: t("totpCodeRequired") });
      setFormError("");
      codeRef.current?.focus();
      return;
    }
    setErrors({});
    setFormError("");
    setBusy(true);
    try {
      const data = await apiRequest<MeResponse & { used_recovery?: boolean }>(
        "/api/v1/auth/login/totp",
        {
          method: "POST",
          body: { challenge, code: totpCode.trim() },
        },
      );
      if (data.used_recovery) push(t("totpUsedRecoveryToast"), "ochre");
      setSession({ user: data.user, csrf: data.csrf });
      router.replace("/");
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        setFormError(t("rateLimited"));
      } else {
        setErrors({ totpCode: t("totpInvalidCode") });
        setFormError(t("totpInvalidCode"));
        codeRef.current?.focus();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleTotpSetupConfirm = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!totpCode.trim()) {
      setErrors({ totpCode: t("totpCodeRequired") });
      setFormError("");
      codeRef.current?.focus();
      return;
    }
    setErrors({});
    setFormError("");
    setBusy(true);
    try {
      const data = await apiRequest<TotpConfirmResponse>("/api/v1/auth/totp/confirm", {
        method: "POST",
        body: { challenge, code: totpCode.trim() },
      });
      setRecoveryCodes(data.recovery_codes);
      if (data.csrf) {
        setPendingSession({ user: data.user, csrf: data.csrf });
      }
      setMode("recovery_codes");
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        setFormError(t("rateLimited"));
      } else {
        setErrors({ totpCode: t("totpInvalidCode") });
        setFormError(t("totpInvalidCode"));
        codeRef.current?.focus();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRecover = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const next: Record<string, string> = {};
    if (!token.trim()) next.token = t("tokenRequired");
    if (newPassword.length < 12) next.newPassword = t("passwordTooShort");
    setErrors(next);
    setFormError("");
    if (Object.keys(next).length > 0) {
      focusFirst(next);
      return;
    }
    setBusy(true);
    try {
      await apiRequest("/api/v1/auth/recover", {
        method: "POST",
        body: { token: token.trim(), password: newPassword },
      });
      push(t("passwordUpdated"), "pine");
      setNewPassword("");
      setToken("");
      setMode("login");
      setFormError("");
    } catch (error) {
      setFormError(
        error instanceof ApiError && error.status === 400
          ? t("recoverFailed")
          : t("actionFailed"),
      );
      tokenRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const headingText =
    mode === "login"
      ? t("loginTitle")
      : mode === "recover"
        ? t("recoverTitle")
        : mode === "totp"
          ? t("totpStepTitle")
          : mode === "totp_setup"
            ? t("totpSetupTitle")
            : t("recoveryCodesTitle");

  const leadText =
    mode === "login"
      ? t("loginLead")
      : mode === "recover"
        ? t("recoverLead")
        : mode === "totp"
          ? t("totpStepLead")
          : mode === "totp_setup"
            ? t("totpSetupLead")
            : t("recoveryCodesHint");

  return (
    <section className="auth-card" aria-labelledby="auth-heading">
      <div>
        <h1 id="auth-heading">{headingText}</h1>
        <p style={{ marginTop: 8 }}>{leadText}</p>
      </div>

      {mode === "login" ? (
        <form onSubmit={handleLogin} noValidate className="form-stack">
          <Field id="email" label={t("email")} error={errors.email}>
            <input
              ref={emailRef}
              id="email"
              type="email"
              dir="ltr"
              className="input"
              autoComplete="username"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errors.email) setErrors((prev) => ({ ...prev, email: "" }));
              }}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? "email-error" : undefined}
            />
          </Field>

          <Field id="password" label={t("password")} error={errors.password}>
            <input
              ref={passwordRef}
              id="password"
              type="password"
              dir="ltr"
              className="input"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errors.password) setErrors((prev) => ({ ...prev, password: "" }));
              }}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? "password-error" : undefined}
            />
          </Field>

          <div className="form-submit-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
            <button type="submit" className="btn btn-primary" style={{ width: "100%" }} aria-disabled={busy}>
              {busy ? t("signingIn") : t("signIn")}
            </button>
            {formError ? (
              <span className="form-status form-status-error" role="alert">
                {formError}
              </span>
            ) : null}
          </div>
        </form>
      ) : mode === "totp" ? (
        <form onSubmit={handleTotpVerify} noValidate className="form-stack">
          <Field id="totpCode" label={t("totpCodeOrRecovery")} error={errors.totpCode}>
            <input
              ref={codeRef}
              id="totpCode"
              type="text"
              dir="ltr"
              className="input mono"
              autoComplete="one-time-code"
              value={totpCode}
              onChange={(e) => {
                setTotpCode(e.target.value);
                if (errors.totpCode) setErrors((prev) => ({ ...prev, totpCode: "" }));
              }}
              aria-invalid={Boolean(errors.totpCode)}
              aria-describedby={errors.totpCode ? "totpCode-error" : undefined}
            />
          </Field>
          <div className="form-submit-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
            <button type="submit" className="btn btn-primary" style={{ width: "100%" }} aria-disabled={busy}>
              {busy ? t("signingIn") : t("totpVerifyBtn")}
            </button>
            {formError ? (
              <span className="form-status form-status-error" role="alert">
                {formError}
              </span>
            ) : null}
          </div>
        </form>
      ) : mode === "totp_setup" && setupData ? (
        <form onSubmit={handleTotpSetupConfirm} noValidate className="form-stack">
          <div className="card" style={{ background: "var(--surface-subtle)" }}>
            <p className="field-label" style={{ marginBottom: 6 }}>{t("totpManualKey")}</p>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <code dir="ltr" className="mono" style={{ fontSize: 13, wordBreak: "break-all" }}>
                {setupData.secret}
              </code>
              <CopyButton value={setupData.secret} />
            </div>
            <p className="field-hint" style={{ display: "block", marginTop: 8 }}>
              {t("totpManualNote")}
            </p>
          </div>
          <Field id="totpCode" label={t("totpEnterCode")} error={errors.totpCode}>
            <input
              ref={codeRef}
              id="totpCode"
              type="text"
              inputMode="numeric"
              dir="ltr"
              className="input mono"
              autoComplete="one-time-code"
              value={totpCode}
              onChange={(e) => {
                setTotpCode(e.target.value);
                if (errors.totpCode) setErrors((prev) => ({ ...prev, totpCode: "" }));
              }}
              aria-invalid={Boolean(errors.totpCode)}
              aria-describedby={errors.totpCode ? "totpCode-error" : undefined}
            />
          </Field>
          <div className="form-submit-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
            <button type="submit" className="btn btn-primary" style={{ width: "100%" }} aria-disabled={busy}>
              {busy ? t("saving") : t("totpConfirmBtn")}
            </button>
            {formError ? (
              <span className="form-status form-status-error" role="alert">
                {formError}
              </span>
            ) : null}
          </div>
        </form>
      ) : mode === "recovery_codes" ? (
        <RecoveryCodesPanel
          codes={recoveryCodes}
          onDone={() => {
            if (pendingSession) {
              setSession(pendingSession);
              router.replace("/");
            } else {
              setMode("login");
            }
          }}
        />
      ) : (
        <form onSubmit={handleRecover} noValidate className="form-stack">
          <Field id="token" label={t("token")} error={errors.token}>
            <input
              ref={tokenRef}
              id="token"
              type="text"
              dir="ltr"
              className="input mono"
              autoComplete="off"
              value={token}
              onChange={(e) => {
                setToken(e.target.value);
                if (errors.token) setErrors((prev) => ({ ...prev, token: "" }));
              }}
              aria-invalid={Boolean(errors.token)}
              aria-describedby={errors.token ? "token-error" : undefined}
            />
          </Field>

          <Field id="newPassword" label={t("newPassword")} error={errors.newPassword}>
            <input
              ref={newPassRef}
              id="newPassword"
              type="password"
              dir="ltr"
              className="input"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                if (errors.newPassword) setErrors((prev) => ({ ...prev, newPassword: "" }));
              }}
              aria-invalid={Boolean(errors.newPassword)}
              aria-describedby={errors.newPassword ? "newPassword-error" : undefined}
            />
          </Field>

          <div className="form-submit-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
            <button type="submit" className="btn btn-primary" style={{ width: "100%" }} aria-disabled={busy}>
              {busy ? t("saving") : t("savePassword")}
            </button>
            {formError ? (
              <span className="form-status form-status-error" role="alert">
                {formError}
              </span>
            ) : null}
          </div>
        </form>
      )}

      {mode !== "recovery_codes" ? (
        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setMode(mode === "login" ? "recover" : "login");
              setErrors({});
              setFormError("");
              setTotpCode("");
              setSetupData(null);
            }}
          >
            {mode === "login" ? t("haveToken") : t("backToLogin")}
          </button>
          <p style={{ fontSize: 12, color: "var(--ink-muted)" }}>{t("inviteOnlyNote")}</p>
        </div>
      ) : null}
    </section>
  );
}
