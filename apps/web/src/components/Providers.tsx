"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { IconClose } from "@/components/Icons";
import { ApiError, apiRequest, registerWakingListener } from "@/lib/api";
import { dict, type DictKey } from "@/lib/i18n";
import type { Language, MeResponse, UserView } from "@/lib/types";

interface I18nCtx {
  lang: Language;
  setLang: (next: Language) => void;
  t: (key: DictKey) => string;
}

const I18nContext = createContext<I18nCtx>({
  lang: "en",
  setLang: () => {},
  t: (key) => dict.en[key],
});

export function useI18n() {
  return useContext(I18nContext);
}

type ToastTone = "pine" | "crimson" | "ochre";
interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastCtx {
  push: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastCtx>({ push: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

interface AuthCtx {
  user: UserView | null;
  csrf: string;
  checked: boolean;
  waking: boolean;
  refreshSession: () => Promise<UserView | null>;
  setSession: (data: MeResponse) => void;
  clearSession: () => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthCtx>({
  user: null,
  csrf: "",
  checked: false,
  waking: false,
  refreshSession: async () => null,
  setSession: () => {},
  clearSession: () => {},
  logout: async () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>("en");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [user, setUser] = useState<UserView | null>(null);
  const [csrf, setCsrf] = useState("");
  const [checked, setChecked] = useState(false);
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("halal-quant.language");
      if (saved === "ar") setLangState("ar");
    } catch {
      // Ignore storage errors in private contexts
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      window.localStorage.setItem("halal-quant.language", next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const t = useCallback((key: DictKey) => dict[lang][key] ?? dict.en[key], [lang]);

  const push = useCallback((message: string, tone: ToastTone = "pine") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5000);
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const setSession = useCallback((data: MeResponse) => {
    setUser(data.user);
    setCsrf(data.csrf);
    setChecked(true);
  }, []);

  const clearSession = useCallback(() => {
    setUser(null);
    setCsrf("");
    setChecked(true);
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiRequest<MeResponse>("/api/v1/auth/me");
      setUser(data.user);
      setCsrf(data.csrf);
      setChecked(true);
      return data.user;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setUser(null);
        setCsrf("");
      }
      setChecked(true);
      return null;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      if (csrf) {
        await apiRequest("/api/v1/auth/logout", { method: "POST", csrf });
      }
    } catch {
      // Always clear local session state on sign-out
    } finally {
      clearSession();
      push(dict[lang].signedOutToast, "ochre");
    }
  }, [clearSession, csrf, lang, push]);

  useEffect(() => {
    registerWakingListener(setWaking);
    void refreshSession();
    return () => registerWakingListener(null);
  }, [refreshSession]);

  const i18nVal = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  const toastVal = useMemo(() => ({ push }), [push]);
  const authVal = useMemo(
    () => ({ user, csrf, checked, waking, refreshSession, setSession, clearSession, logout }),
    [user, csrf, checked, waking, refreshSession, setSession, clearSession, logout],
  );

  return (
    <I18nContext.Provider value={i18nVal}>
      <ToastContext.Provider value={toastVal}>
        <AuthContext.Provider value={authVal}>
          {children}
          <div className="toast-region" role="region" aria-label="Notifications" aria-live="polite">
            {toasts.map((item) => (
              <div key={item.id} className={`toast toast-${item.tone}`} role="status">
                <span>{item.message}</span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t("closeToast")}
                  onClick={() => dismiss(item.id)}
                >
                  <IconClose size={16} />
                </button>
              </div>
            ))}
          </div>
        </AuthContext.Provider>
      </ToastContext.Provider>
    </I18nContext.Provider>
  );
}
