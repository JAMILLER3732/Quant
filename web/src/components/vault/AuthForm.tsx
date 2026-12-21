"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

type Mode = "login" | "join" | "setup";

const field =
  "w-full rounded-v border border-v-border bg-v-bg px-2 py-1.5 text-v-fg placeholder:text-v-cmt focus:border-v-accent focus:outline-none";

export default function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const sp = useSearchParams();
  const [form, setForm] = useState({ username: "", password: "", confirm: "", display_name: "", code: sp.get("code") ?? "", setupKey: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [inviteInfo, setInviteInfo] = useState<{ valid: boolean; role: string | null; reason: string | null } | null>(null);
  const [setupState, setSetupState] = useState<{ needsSetup: boolean; configured: boolean } | null>(null);

  useEffect(() => {
    if (mode === "setup" || mode === "login")
      fetch("/api/vault/auth/setup").then((r) => r.json()).then(setSetupState).catch(() => {});
  }, [mode]);
  useEffect(() => {
    if (mode !== "join" || form.code.trim().length < 10) return;
    const t = setTimeout(() => {
      fetch(`/api/vault/invites/check?code=${encodeURIComponent(form.code.trim())}`).then((r) => r.json()).then(setInviteInfo).catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [form.code, mode]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (mode !== "login" && form.password !== form.confirm) {
      setError("Passwords don't match.");
      return;
    }
    setBusy(true);
    try {
      const url = mode === "login" ? "/api/vault/auth/login" : mode === "join" ? "/api/vault/auth/join" : "/api/vault/auth/setup";
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error || "Request failed.");
        return;
      }
      const next = sp.get("next");
      router.push(next && next.startsWith("/vault") ? next : "/vault");
      router.refresh();
    } catch {
      setError("Couldn't reach the vault. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "login" ? "ssh vault" : mode === "join" ? "git clone --invite" : "vault init";
  return (
    <div className="w-full max-w-md">
      <pre className="mb-4 select-none text-[10px] leading-tight text-v-accent sm:text-xs">{`┌─────────────────────────────────────┐
│  ▓▓ research-vault                  │
│  futures algo research · invite-only │
└─────────────────────────────────────┘`}</pre>
      <div className="overflow-hidden rounded-v border border-v-border bg-v-bg2 shadow-2xl" style={{ borderRadius: 22 }}>
        <div className="flex items-center gap-1.5 border-b border-v-border px-3 py-1.5 text-xs">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
          <span className="ml-2 text-v-muted">{title}</span>
        </div>
        <form onSubmit={submit} className="space-y-3 p-4 text-sm">
          <div className="text-xs text-v-muted">
            <span className="text-v-ok">$</span> {title} <span className="v-caret" />
          </div>

          {mode === "login" && setupState?.needsSetup && (
            <div className="rounded-v border border-v-warn/50 bg-v-warn/10 px-3 py-2 text-xs text-v-warn">
              No accounts exist yet. <Link className="underline" href="/vault/setup">Run first-time setup →</Link>
            </div>
          )}
          {mode === "setup" && setupState && !setupState.needsSetup && (
            <div className="rounded-v border border-v-err/50 bg-v-err/10 px-3 py-2 text-xs text-v-err">
              Vault is already initialized. <Link className="underline" href="/vault/login">Sign in</Link>
            </div>
          )}
          {mode === "setup" && setupState && !setupState.configured && (
            <div className="rounded-v border border-v-err/50 bg-v-err/10 px-3 py-2 text-xs text-v-err">
              Server is missing VAULT_SETUP_KEY / ADMIN_PASSWORD env var.
            </div>
          )}

          {mode === "setup" && (
            <L label="setup_key" hint="value of VAULT_SETUP_KEY (or ADMIN_PASSWORD) on the server">
              <input type="password" className={field} value={form.setupKey} onChange={set("setupKey")} autoFocus />
            </L>
          )}
          {mode === "join" && (
            <L label="invite_code" hint={inviteInfo && form.code.trim().length >= 10 ? (inviteInfo.valid ? <span className="text-v-ok">✓ valid — joins as {inviteInfo.role}</span> : <span className="text-v-err">✗ {inviteInfo.reason}</span>) : "VLT-XXXX-XXXX-XXXX-XXXX"}>
              <input className={field} value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} autoFocus={!form.code} placeholder="VLT-…" />
            </L>
          )}
          <L label="username" hint={mode !== "login" ? "lowercase, 2–24 chars: a-z 0-9 . _ -" : undefined}>
            <input
              className={field}
              value={form.username}
              onChange={(e) => setForm((f) => ({ ...f, username: e.target.value.toLowerCase() }))}
              autoFocus={mode === "login" || (mode === "join" && !!form.code)}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
          </L>
          {mode !== "login" && (
            <L label="display_name" hint="optional">
              <input className={field} value={form.display_name} onChange={set("display_name")} />
            </L>
          )}
          <L label="password" hint={mode !== "login" ? "min 8 characters" : undefined}>
            <input type="password" className={field} value={form.password} onChange={set("password")} autoComplete={mode === "login" ? "current-password" : "new-password"} />
          </L>
          {mode !== "login" && (
            <L label="confirm_password">
              <input type="password" className={field} value={form.confirm} onChange={set("confirm")} autoComplete="new-password" />
            </L>
          )}
          {error && (
            <div className="text-xs text-v-err">
              <span className="font-semibold">error:</span> {error}
            </div>
          )}
          <button type="submit" disabled={busy} className="w-full rounded-v bg-v-accent px-3 py-2.5 text-sm font-semibold text-v-bg hover:brightness-110 disabled:opacity-50">
            {busy ? "connecting…" : mode === "login" ? "→ authenticate" : mode === "join" ? "→ accept invite & create account" : "→ initialize vault (owner)"}
          </button>
          <div className="flex justify-between pt-1 text-xs text-v-muted">
            {mode !== "login" ? <Link href="/vault/login" className="v-tap hover:text-v-fg">← have an account? sign in</Link> : <Link href="/vault/join" className="v-tap hover:text-v-fg">have an invite code? join →</Link>}
            <Link href="/" className="v-tap hover:text-v-fg">exit</Link>
          </div>
        </form>
      </div>
      <p className="mt-3 text-center text-[11px] text-v-cmt">{"// access is invite-only. ask a vault admin for a code."}</p>
    </div>
  );
}

function L({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="block">
      <div className="mb-1 text-xs">
        <span className="text-v-kw">let</span> <span className="text-v-accent">{label}</span> <span className="text-v-muted">=</span>
      </div>
      {children}
      {hint && <div className="mt-1 text-[11px] text-v-cmt">{hint}</div>}
    </label>
  );
}
