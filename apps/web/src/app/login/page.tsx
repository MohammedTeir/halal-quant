"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth, useI18n, useToast } from "@/components/Providers";
import { Field } from "@/components/Ui";
import { ApiError, apiRequest } from "@/lib/api";
import type { MeResponse } from "@/lib/types";

export default function LoginPage() {
  const router = useRouter();
  const { t } = useI18n();
  const { setSession } = useAuth();
  const { push } = useToast();

  const [mode, setMode] = useState<"login" | "recover">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const tokenRef = useRef<HTMLInputElement>(null);
  const newPassRef = useRef<HTMLInputElement>(null);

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
      const data = await apiRequest<MeResponse>("/api/v1/auth/login", {
        method: "POST",
        body: { email: email.trim(), password },
      });
      setSession(data);
      router.replace("/");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setErrors({ password: t("invalidCredentials") });
        setFormError(t("invalidCredentials"));
        passwordRef.current?.focus();
      } else if (error instanceof ApiError && error.status === 429) {
        setFormError(t("rateLimited"));
      } else {
        setFormError(error instanceof ApiError ? error.message : t("actionFailed"));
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

  return (
    <section className="auth-card" aria-labelledby="auth-heading">
      <div>
        <h1 id="auth-heading">{mode === "login" ? t("loginTitle") : t("recoverTitle")}</h1>
        <p style={{ marginTop: 8 }}>
          {mode === "login" ? t("loginLead") : t("recoverLead")}
        </p>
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

      <div style={{ borderTop: "1px solid var(--border)", paddingTop: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setMode(mode === "login" ? "recover" : "login");
            setErrors({});
            setFormError("");
          }}
        >
          {mode === "login" ? t("haveToken") : t("backToLogin")}
        </button>
        <p style={{ fontSize: 12, color: "var(--ink-muted)" }}>{t("inviteOnlyNote")}</p>
      </div>
    </section>
  );
}
