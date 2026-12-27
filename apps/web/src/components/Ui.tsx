"use client";

import React from "react";
import Link from "next/link";
import { IconCopy } from "@/components/Icons";
import { useI18n, useToast } from "@/components/Providers";

export function formatCurrency(value: string | number | null | undefined, lang: string): string {
  if (value === null || value === undefined || value === "") return "N/A";
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  return new Intl.NumberFormat(lang === "ar" ? "ar-u-nu-latn" : "en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatNumber(value: string | number | null | undefined, lang: string): string {
  if (value === null || value === undefined || value === "") return "0";
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  return new Intl.NumberFormat(lang === "ar" ? "ar-u-nu-latn" : "en-US", {
    maximumFractionDigits: 4,
  }).format(num);
}

export function formatDateTime(value: string | number | null | undefined, lang: string): string {
  if (value === null || value === undefined || value === "") return "N/A";
  const d = typeof value === "number" ? new Date(value * 1000) : new Date(value);
  if (Number.isNaN(d.getTime())) return "N/A";
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-u-nu-latn" : "en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function shortHash(value: string | null | undefined): string {
  if (!value) return "";
  if (value.length <= 16) return value;
  return `${value.slice(0, 8)}…${value.slice(-6)}`;
}

export type PillTone = "pine" | "ochre" | "crimson" | "blue" | "neutral";

export function StatusPill({
  tone,
  children,
}: {
  tone: PillTone;
  children: React.ReactNode;
}) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

export function statusTone(status: string): PillTone {
  const s = status.toUpperCase();
  if (["MATCH", "SENT", "RECENT", "APPROVED", "FILLED", "PASS", "PASSED", "CURRENT_OBSERVATION", "ACTIVE", "OK"].includes(s)) {
    return "pine";
  }
  if (["CRITICAL", "REJECTED", "HALTED", "DRIFT", "MISMATCH", "FAIL", "FAILED", "CANCELLED", "UNCERTAIN", "STOPPED"].includes(s)) {
    return "crimson";
  }
  if (["WAIT_DATA", "PENDING_REVIEW", "UNVERIFIED", "STALE", "STALE_OBSERVATION", "RETRY", "QUEUED", "PAUSED", "UNAVAILABLE", "INCOMPLETE"].includes(s)) {
    return "ochre";
  }
  if (["FORWARD", "SYNTHETIC", "RUNNING", "PARTIALLY_FILLED", "ACCEPTED", "SENDING"].includes(s)) {
    return "blue";
  }
  return "neutral";
}

export function PageHeader({
  title,
  lead,
  actions,
}: {
  title: string;
  lead: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        <p className="page-lead">{lead}</p>
      </div>
      {actions ? <div className="page-head-actions">{actions}</div> : null}
    </header>
  );
}

export function EmptyState({
  title,
  body,
  actionHref,
  actionLabel,
}: {
  title: string;
  body: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      <p>{body}</p>
      {actionHref && actionLabel ? (
        <Link href={actionHref} className="btn">
          {actionLabel}
        </Link>
      ) : null}
    </div>
  );
}

export function CopyButton({ value, label }: { value: string; label?: string }) {
  const { t } = useI18n();
  const { push } = useToast();
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      push(t("copied"), "pine");
    } catch {
      push(t("copyFailed"), "crimson");
    }
  };
  return (
    <button
      type="button"
      className={label ? "btn" : "icon-btn"}
      onClick={handleCopy}
      aria-label={label ? undefined : `${t("copy")} ${shortHash(value)}`}
      title={t("copy")}
    >
      <IconCopy />
      {label ? <span>{label}</span> : null}
    </button>
  );
}

export function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      {children}
      {hint && !error ? (
        <span id={`${id}-hint`} className="field-hint">
          {hint}
        </span>
      ) : null}
      {error ? (
        <span id={`${id}-error`} className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
