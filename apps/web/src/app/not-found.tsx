"use client";

import Link from "next/link";
import { useI18n } from "@/components/Providers";
import { PageHeader } from "@/components/Ui";

export default function NotFound() {
  const { t } = useI18n();
  return (
    <div className="card">
      <PageHeader
        title={t("notFoundTitle")}
        lead={t("notFoundBody")}
        actions={
          <Link href="/" className="btn btn-primary">
            {t("returnOverview")}
          </Link>
        }
      />
    </div>
  );
}
