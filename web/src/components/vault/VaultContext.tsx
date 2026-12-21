"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { WorkspaceConfig } from "@/lib/vault/config";
import { langById, type LangSpec } from "@/lib/vault/lang";
import { mergePrefs, type Prefs } from "@/lib/vault/prefs";
import { FONTS, themeById, type ThemeColors } from "@/lib/vault/themes";
import { api, ApiError, copyText } from "@/lib/vault/client";

export type Me = {
  id: number;
  username: string;
  display_name: string;
  role: "owner" | "admin" | "member" | "viewer";
  avatar_color: string;
  bio: string;
};

type Toast = { id: number; kind: "ok" | "err" | "info"; text: string };
type ConfirmReq = { text: string; resolve: (ok: boolean) => void; danger?: boolean };

type Ctx = {
  me: Me;
  setMe: (m: Partial<Me>) => void;
  config: WorkspaceConfig;
  setConfig: (c: WorkspaceConfig) => void;
  saveConfig: (c: WorkspaceConfig, summary?: string) => Promise<void>;
  prefs: Prefs;
  setPrefs: (p: Partial<Prefs>) => void;
  lang: LangSpec;
  colors: ThemeColors;
  canEdit: boolean;
  isAdmin: boolean;
  toast: (text: string, kind?: Toast["kind"]) => void;
  confirm: (text: string, danger?: boolean) => Promise<boolean>;
  /** Copy to the clipboard and say so (or say that it failed). */
  copy: (text: string, done?: string) => Promise<void>;
  fmt: Formatters;
};

export type Formatters = {
  money: (v: number | string | null | undefined, decimals?: number) => string;
  num: (v: number | string | null | undefined, d?: number) => string;
  pct: (v: number | string | null | undefined, d?: number) => string;
  date: (v: string | null | undefined) => string;
  datetime: (v: string | null | undefined) => string;
  rel: (v: string | null | undefined) => string;
};

const VaultCtx = createContext<Ctx | null>(null);

export function useVault(): Ctx {
  const c = useContext(VaultCtx);
  if (!c) throw new Error("useVault outside VaultProvider");
  return c;
}

export function relTime(v: string | null | undefined): string {
  if (!v) return "—";
  const s = (Date.now() - new Date(v).getTime()) / 1000;
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.round(s / 86400)}d ago`;
  if (s < 86400 * 365) return `${Math.round(s / (86400 * 30))}mo ago`;
  return `${(s / (86400 * 365)).toFixed(1)}y ago`;
}

function makeFormatters(p: Prefs): Formatters {
  const toNum = (v: number | string | null | undefined) => (v === null || v === undefined || v === "" ? null : Number(v));
  const fmtDate = (v: string | null | undefined, withTime: boolean) => {
    if (!v) return "—";
    if (p.dateFormat === "relative") return relTime(v);
    const d = new Date(v.length === 10 ? `${v}T00:00:00` : v);
    if (isNaN(d.getTime())) return v;
    const pad = (n: number) => String(n).padStart(2, "0");
    const y = d.getFullYear(), m = pad(d.getMonth() + 1), dd = pad(d.getDate());
    const base = p.dateFormat === "us" ? `${m}/${dd}/${y}` : p.dateFormat === "eu" ? `${dd}.${m}.${y}` : `${y}-${m}-${dd}`;
    return withTime && v.length > 10 ? `${base} ${pad(d.getHours())}:${pad(d.getMinutes())}` : base;
  };
  return {
    money: (v, decimals) => {
      const n = toNum(v);
      if (n === null || !Number.isFinite(n)) return "—";
      try {
        return new Intl.NumberFormat(undefined, {
          style: "currency",
          currency: p.currency || "USD",
          maximumFractionDigits: decimals ?? p.pnlDecimals,
          minimumFractionDigits: decimals ?? p.pnlDecimals,
        }).format(n);
      } catch {
        return n.toFixed(decimals ?? p.pnlDecimals);
      }
    },
    num: (v, d = 2) => {
      const n = toNum(v);
      return n === null || !Number.isFinite(n) ? "—" : n.toLocaleString(undefined, { maximumFractionDigits: d });
    },
    pct: (v, d = 1) => {
      const n = toNum(v);
      return n === null || !Number.isFinite(n) ? "—" : `${(n * 100).toFixed(d)}%`;
    },
    date: (v) => fmtDate(v, false),
    datetime: (v) => fmtDate(v, true),
    rel: relTime,
  };
}

export function VaultProvider({
  initialMe,
  initialConfig,
  initialPrefs,
  children,
}: {
  initialMe: Me;
  initialConfig: WorkspaceConfig;
  initialPrefs: Prefs;
  children: React.ReactNode;
}) {
  const [me, setMeState] = useState(initialMe);
  const [config, setConfig] = useState(initialConfig);
  const [prefs, setPrefsState] = useState(() => mergePrefs(initialPrefs));
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirmReq, setConfirmReq] = useState<ConfirmReq | null>(null);
  const pending = useRef<Partial<Prefs>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toast = useCallback((text: string, kind: Toast["kind"] = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "err" ? 6000 : 3000);
  }, []);

  const copy = useCallback(
    async (text: string, done = "copied") => {
      if (await copyText(text)) toast(done, "info");
      else toast("Couldn't copy. Select the text and copy it by hand.", "err");
    },
    [toast]
  );

  // A button whose request fails says why instead of silently doing nothing.
  useEffect(() => {
    const h = (e: PromiseRejectionEvent) => {
      const r = e.reason;
      if (!(r instanceof ApiError || r instanceof TypeError)) return;
      e.preventDefault();
      console.warn(r);
      toast(r instanceof ApiError ? r.message : "Couldn't reach the vault. Check your connection and try again.", "err");
    };
    window.addEventListener("unhandledrejection", h);
    return () => window.removeEventListener("unhandledrejection", h);
  }, [toast]);

  // Prefs apply instantly and persist with a short debounce.
  const setPrefs = useCallback(
    (p: Partial<Prefs>) => {
      setPrefsState((cur) => mergePrefs({ ...cur, ...p }));
      pending.current = { ...pending.current, ...p };
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(async () => {
        const body = pending.current;
        pending.current = {};
        try {
          await api("me", { method: "PATCH", body: { prefs: body } });
        } catch (e) {
          toast(`Couldn't save preferences: ${e instanceof Error ? e.message : e}`, "err");
        }
      }, 500);
    },
    [toast]
  );

  const saveConfig = useCallback(
    async (c: WorkspaceConfig, summary?: string) => {
      const r = await api<{ config: WorkspaceConfig }>("config", { method: "PUT", body: { config: c, summary } });
      setConfig(r.config);
    },
    []
  );

  const confirm = useCallback(
    (text: string, danger = true) =>
      prefs.confirmDeletes || !danger
        ? new Promise<boolean>((resolve) => setConfirmReq({ text, resolve, danger }))
        : Promise.resolve(true),
    [prefs.confirmDeletes]
  );

  const theme = themeById(prefs.theme);
  const colors = useMemo(() => ({ ...theme.colors, ...prefs.colorOverrides }) as ThemeColors, [theme, prefs.colorOverrides]);
  const font = FONTS.find((f) => f.id === prefs.font);

  const style = useMemo(() => {
    const s: Record<string, string> = {};
    for (const [k, v] of Object.entries(colors)) s[`--v-${k}`] = v;
    s["--v-font"] = font?.cssVar ? `var(${font.cssVar})` : "ui-monospace";
    s["--v-code-font"] = s["--v-font"];
    s["--v-fs"] = `${prefs.fontSize}px`;
    s["--v-lh"] = String(prefs.lineHeight);
    s["--v-radius"] = `${prefs.radius}px`;
    s["colorScheme"] = theme.dark ? "dark" : "light";
    return s as React.CSSProperties;
  }, [colors, font, prefs.fontSize, prefs.lineHeight, prefs.radius, theme.dark]);

  useEffect(() => {
    // Keep the page background in sync for overscroll areas.
    document.body.style.background = colors.bg;
    return () => {
      document.body.style.background = "";
    };
  }, [colors.bg]);

  const value: Ctx = {
    me,
    setMe: (m) => setMeState((cur) => ({ ...cur, ...m })),
    config,
    setConfig,
    saveConfig,
    prefs,
    setPrefs,
    lang: langById(prefs.lang),
    colors,
    canEdit: me.role !== "viewer",
    isAdmin: me.role === "owner" || me.role === "admin",
    toast,
    confirm,
    copy,
    fmt: makeFormatters(prefs),
  };

  return (
    <VaultCtx.Provider value={value}>
      <div
        className="vault fixed inset-0 flex flex-col overflow-hidden"
        style={style}
        data-layout={prefs.layout}
        data-density={prefs.density}
        data-ligatures={String(prefs.ligatures)}
        data-scanlines={String(prefs.scanlines)}
        data-glow={String(prefs.glow)}
        data-animations={String(prefs.animations)}
        data-cursor-blink={String(prefs.cursorBlink)}
      >
        {children}
        <div className="v-toasts pointer-events-none fixed bottom-8 right-4 z-[90] flex flex-col gap-2" role="status">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="pointer-events-auto rounded-v border border-v-border bg-v-bg2 px-3 py-2 text-xs shadow-lg max-w-sm"
              style={{ borderLeft: `3px solid var(--v-${t.kind === "err" ? "err" : t.kind === "info" ? "accent" : "ok"})` }}
            >
              <span className={t.kind === "err" ? "text-v-err" : t.kind === "info" ? "text-v-accent" : "text-v-ok"}>
                {t.kind === "err" ? "✗ error" : t.kind === "info" ? "ℹ info" : "✓ ok"}
              </span>{" "}
              <span className="text-v-fg">{t.text}</span>
            </div>
          ))}
        </div>
        {confirmReq && (
          <div className="v-overlay fixed inset-0 z-[95] flex items-center justify-center bg-black/50" onClick={() => { confirmReq.resolve(false); setConfirmReq(null); }}>
            <div className="w-full max-w-md rounded-v border border-v-border bg-v-bg2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="border-b border-v-border px-4 py-2 text-xs text-v-muted">
                <span className="text-v-warn">⚠</span> confirm.sh
              </div>
              <div className="px-4 py-4 text-sm">
                <span className="text-v-cmt">$ </span>
                {confirmReq.text}
                <div className="mt-1 text-v-muted text-xs">[y/N]</div>
              </div>
              <div className="flex justify-end gap-2 px-4 pb-4">
                <button
                  autoFocus
                  className="v-tap rounded-v border border-v-border px-3 py-1 text-xs hover:bg-v-bg3"
                  onClick={() => { confirmReq.resolve(false); setConfirmReq(null); }}
                >
                  N — cancel
                </button>
                <button
                  className="v-tap rounded-v px-3 py-1 text-xs font-semibold text-v-bg"
                  style={{ background: confirmReq.danger ? "var(--v-err)" : "var(--v-accent)" }}
                  onClick={() => { confirmReq.resolve(true); setConfirmReq(null); }}
                >
                  y — proceed
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </VaultCtx.Provider>
  );
}
