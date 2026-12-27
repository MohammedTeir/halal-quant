"use client";

import React from "react";
import { useI18n, useToast } from "@/components/Providers";
import { CopyButton } from "@/components/Ui";

export function RecoveryCodesPanel({
  codes,
  onDone,
}: {
  codes: string[];
  onDone?: () => void;
}) {
  const { t } = useI18n();
  const { push } = useToast();
  const joined = codes.join("\n");

  const download = () => {
    const blob = new Blob([`${t("recoveryCodesFileHeader")}\n\n${joined}\n`], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "halal-quant-recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
    push(t("recoveryCodesDownloaded"), "pine");
  };

  return (
    <div className="card" style={{ background: "var(--ochre-soft)", borderColor: "var(--ochre)" }}>
      <p style={{ fontWeight: 600, color: "var(--ochre)", marginBottom: 6 }}>
        {t("recoveryCodesTitle")}
      </p>
      <p style={{ fontSize: 13, color: "var(--ink-secondary)", marginBottom: 12 }}>
        {t("recoveryCodesHint")}
      </p>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
          gap: 8,
          marginBottom: 12,
        }}
      >
        {codes.map((code) => (
          <code
            key={code}
            dir="ltr"
            className="mono"
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius-sm)",
              padding: "8px 10px",
              textAlign: "center",
              fontWeight: 500,
            }}
          >
            {code}
          </code>
        ))}
      </div>
      <div className="btn-row">
        <CopyButton value={joined} label={t("copyAllCodes")} />
        <button type="button" className="btn" onClick={download}>
          {t("downloadCodes")}
        </button>
        {onDone ? (
          <button type="button" className="btn btn-primary" onClick={onDone}>
            {t("recoveryCodesSaved")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
