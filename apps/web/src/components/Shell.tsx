"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BrandMark,
  IconAccount,
  IconAdmin,
  IconAlert,
  IconAudit,
  IconBell,
  IconClose,
  IconMenu,
  IconOverview,
  IconPaper,
  IconPortfolio,
  IconResearch,
  IconSignals,
} from "@/components/Icons";
import { useAuth, useI18n } from "@/components/Providers";
import { StatusPill } from "@/components/Ui";
import type { DictKey } from "@/lib/i18n";

interface NavItem {
  href: string;
  key: DictKey;
  Icon: React.ComponentType<{ size?: number }>;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/", key: "navOverview", Icon: IconOverview },
  { href: "/signals/", key: "navSignals", Icon: IconSignals },
  { href: "/portfolio/", key: "navPortfolio", Icon: IconPortfolio },
  { href: "/paper/", key: "navPaper", Icon: IconPaper },
  { href: "/research/", key: "navResearch", Icon: IconResearch },
  { href: "/notifications/", key: "navNotifications", Icon: IconBell },
  { href: "/audit/", key: "navAudit", Icon: IconAudit },
  { href: "/account/", key: "navAccount", Icon: IconAccount },
  { href: "/admin/users/", key: "navAdmin", Icon: IconAdmin, adminOnly: true },
];

function matchesRoute(pathname: string, href: string): boolean {
  const normPath = pathname.endsWith("/") ? pathname : `${pathname}/`;
  const normHref = href.endsWith("/") ? href : `${href}/`;
  return normPath === normHref;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const { lang, setLang, t } = useI18n();
  const { user, checked, waking, logout } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isLoginRoute = matchesRoute(pathname, "/login/");

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!checked) return;
    if (!user && !isLoginRoute) {
      router.replace("/login/");
    } else if (user && isLoginRoute) {
      router.replace("/");
    }
  }, [checked, isLoginRoute, router, user]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (isLoginRoute) {
    return (
      <div className="auth-page">
        <header className="auth-topbar">
          <div className="auth-brand">
            <BrandMark size={32} />
            <span className="bidi">HALAL QUANT</span>
          </div>
          <div className="topbar-actions">
            <StatusPill tone="ochre">{t("railLiveOff")}</StatusPill>
            <select
              id="language"
              className="lang-select"
              aria-label={t("languageLabel")}
              value={lang}
              onChange={(e) => setLang(e.target.value === "ar" ? "ar" : "en")}
            >
              <option value="en">English</option>
              <option value="ar">العربية</option>
            </select>
          </div>
        </header>
        {waking ? (
          <div style={{ padding: "12px 16px 0", maxWidth: 472, width: "100%", marginInline: "auto" }}>
            <div className="safety-banner" role="status" aria-live="polite">
              <IconAlert />
              <span>{t("wakingApi")}</span>
            </div>
          </div>
        ) : null}
        <main className="auth-main">{children}</main>
        <footer className="site-footer">
          <span className="bidi">{t("footerLeft")}</span>
          <span>{t("footerRight")}</span>
        </footer>
      </div>
    );
  }

  const currentNav = NAV_ITEMS.find((item) => matchesRoute(pathname, item.href));

  return (
    <div className="shell">
      <div
        className={`drawer-backdrop${drawerOpen ? " open" : ""}`}
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />
      <aside className={`rail${drawerOpen ? " rail-open" : ""}`} aria-label={t("workspaceLabel")}>
        <div className="rail-inner">
          <div className="rail-head">
            <Link href="/" className="brand">
              <BrandMark size={38} />
              <span className="brand-text">
                <span className="brand-name bidi">HALAL QUANT</span>
                <span className="brand-sub">{t("brandSub")}</span>
              </span>
            </Link>
            <button
              type="button"
              className="drawer-close"
              onClick={() => setDrawerOpen(false)}
              aria-label={t("menuClose")}
            >
              <IconClose />
            </button>
          </div>

          <p className="rail-section-label">{t("workspaceLabel")}</p>
          <nav className="rail-nav" aria-label={t("workspaceLabel")}>
            {NAV_ITEMS.filter((item) => !item.adminOnly || user?.role === "admin").map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rail-link"
                aria-current={matchesRoute(pathname, item.href) ? "page" : undefined}
              >
                <item.Icon />
                <span>{t(item.key)}</span>
              </Link>
            ))}
          </nav>

          <div className="rail-foot">
            <div className="rail-mode">
              <span className="rail-dot" aria-hidden="true" />
              <span>{t("railMode")}</span>
            </div>
            <p className="rail-note">{t("railLiveOff")}</p>
            {user ? (
              <button
                type="button"
                className="btn btn-rail"
                onClick={async () => {
                  await logout();
                  router.replace("/login/");
                }}
              >
                {t("lockSession")}
              </button>
            ) : null}
          </div>
        </div>
      </aside>

      <div className="main-wrap">
        <header className="topbar">
          <div className="topbar-start">
            <button
              type="button"
              className="menu-btn"
              onClick={() => setDrawerOpen(true)}
              aria-label={t("menuOpen")}
              aria-expanded={drawerOpen}
            >
              <IconMenu />
            </button>
            <div className="breadcrumb">
              <span className="hide-xs">{t("workspaceLabel")}</span>
              <span className="hide-xs" aria-hidden="true">/</span>
              <strong>{currentNav ? t(currentNav.key) : t("navOverview")}</strong>
            </div>
          </div>
          <div className="topbar-actions">
            <StatusPill tone={user ? "pine" : "ochre"}>
              {user ? t("connected") : t("disconnected")}
            </StatusPill>
            <select
              id="language"
              className="lang-select"
              aria-label={t("languageLabel")}
              value={lang}
              onChange={(e) => setLang(e.target.value === "ar" ? "ar" : "en")}
            >
              <option value="en">English</option>
              <option value="ar">العربية</option>
            </select>
          </div>
        </header>

        <main className="content">
          {waking ? (
            <div className="safety-banner" role="status" aria-live="polite">
              <IconAlert />
              <span>{t("wakingApi")}</span>
            </div>
          ) : null}
          <div className="safety-banner" role="note">
            <IconAlert />
            <span>{t("safetyNotice")}</span>
          </div>
          {!checked || !user ? (
            <div aria-busy="true" aria-label={t("loadingLabel")} className="form-stack">
              <div className="skeleton" style={{ height: 36, width: "36%" }} />
              <div className="kpi-grid">
                <div className="skeleton" style={{ height: 108 }} />
                <div className="skeleton" style={{ height: 108 }} />
                <div className="skeleton" style={{ height: 108 }} />
                <div className="skeleton" style={{ height: 108 }} />
              </div>
              <div className="skeleton" style={{ height: 220 }} />
            </div>
          ) : (
            children
          )}
        </main>

        <footer className="site-footer">
          <span className="bidi">{t("footerLeft")}</span>
          <span>{t("footerRight")}</span>
        </footer>
      </div>
    </div>
  );
}
