import type { Metadata } from "next";
import { fontVars } from "../fonts";

export const metadata: Metadata = { appleWebApp: { capable: true, title: "Vault", statusBarStyle: "black" }, title: "vault · sign in", description: "Invite-only research log for futures algo development.", robots: { index: false, follow: false } };

// Unauthenticated vault pages: fixed "Session" palette (no user prefs yet).
const VARS = {
  "--v-bg": "#0b0b0d", "--v-bg2": "#141417", "--v-bg3": "#1a1a1e", "--v-border": "#27272c", "--v-fg": "#f2f2f4",
  "--v-muted": "#a3a3ab", "--v-accent": "#7aa2ff", "--v-kw": "#ff5fa8", "--v-str": "#4fe3f0", "--v-num": "#f4b740",
  "--v-fn": "#f2f2f4", "--v-type": "#4fe3f0", "--v-cmt": "#6c6c75", "--v-ok": "#41d17d", "--v-warn": "#f4b740",
  "--v-err": "#ff5fa8", "--v-sel": "#24304a", "--v-font": "var(--font-jetbrains)", "--v-code-font": "var(--font-jetbrains)", "--v-fs": "14px",
} as React.CSSProperties;

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={fontVars}>
      <div className="vault fixed inset-0 overflow-y-auto" style={VARS} data-layout="session" data-cursor-blink="true">
        <div className="flex min-h-full items-center justify-center p-4">{children}</div>
      </div>
    </div>
  );
}
