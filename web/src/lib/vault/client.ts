"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

/** A phone, upright or on its side. Same condition as the phone blocks in globals.css. */
export const PHONE = "(max-width: 820px), (max-height: 500px) and (pointer: coarse)";

export function useIsPhone(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(PHONE);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(PHONE).matches,
    () => false
  );
}

/** Copies text; false when the browser refuses, so nobody is told "copied" when nothing was. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // older browsers and pages without clipboard permission
    const el = document.createElement("textarea");
    el.value = text;
    el.style.cssText = "position:fixed;top:0;opacity:0;font-size:16px";
    document.body.appendChild(el);
    el.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      el.remove();
    }
  }
}

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(path.startsWith("/") ? path : `/api/vault/${path}`, {
    method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
    headers: opts.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && typeof window !== "undefined" && !path.includes("auth/")) {
    window.location.assign(new URL(`/vault/login?next=${encodeURIComponent(window.location.pathname)}`, window.location.origin).href);
  }
  if (!res.ok) throw new ApiError((data as { error?: string }).error || `Request failed (${res.status})`, res.status);
  return data as T;
}

/** Tiny data hook: fetches `path` (relative to /api/vault), exposes reload.
 * Data for a previous path is never shown for a new one; a reload of the
 * same path keeps showing the current data until the fresh copy arrives. */
export function useFetch<T>(path: string | null) {
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<{ path: string | null; key: string | null; data: T | null; error: string | null }>({
    path: null,
    key: null,
    data: null,
    error: null,
  });
  const key = path ? `${path}#${nonce}` : null;
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    const k = `${path}#${nonce}`;
    api<T>(path).then(
      (d) => {
        if (!cancelled) setState({ path, key: k, data: d, error: null });
      },
      (e) => {
        if (!cancelled)
          setState((s) => ({ path, key: k, data: s.path === path ? s.data : null, error: e instanceof Error ? e.message : String(e) }));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [path, nonce]);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const setData = useCallback((d: T) => setState((s) => ({ ...s, data: d })), []);
  const current = state.path === path;
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: key !== null && state.key !== key,
    reload,
    setData,
  };
}

export function qs(params: Record<string, string | number | undefined | null | false>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "" && v !== false) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function downloadText(filename: string, text: string, mime = "text/plain") {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function toCsv(rows: Record<string, unknown>[], cols?: string[]): string {
  if (!rows.length) return "";
  const keys = cols ?? Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [keys.join(","), ...rows.map((r) => keys.map((k) => esc(r[k])).join(","))].join("\n");
}

/** Notify the shell (explorer tree, counters) that data changed. */
export function emitChange() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("vault:changed"));
}

/** Set the document/tab title for the current vault page. */
export function useTabTitle(title: string | null | undefined) {
  useEffect(() => {
    if (!title) return;
    document.title = `${title} · vault`;
    window.dispatchEvent(new CustomEvent("vault:title", { detail: { href: window.location.pathname, title } }));
  }, [title]);
}
