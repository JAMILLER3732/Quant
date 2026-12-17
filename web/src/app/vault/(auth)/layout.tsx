import type { Metadata } from "next";
import { fontVars } from "../fonts";

export const metadata: Metadata = { title: "vault · sign in", description: "Invite-only research log for futures algo development.", robots: { index: false, follow: false } };

// Unauthenticated vault pages: fixed Tokyo Night palette (no user prefs yet).
const VARS = {
  "--v-bg": "#1a1b26", "--v-bg2": "#16161e", "--v-bg3": "#24283b", "--v-border": "#2f3549", "--v-fg": "#c0caf5",
  "--v-muted": "#737aa2", "--v-accent": "#7aa2f7", "--v-kw": "#bb9af7", "--v-str": "#9ece6a", "--v-num": "#ff9e64",
  "--v-fn": "#7aa2f7", "--v-type": "#2ac3de", "--v-cmt": "#565f89", "--v-ok": "#9ece6a", "--v-warn": "#e0af68",
  "--v-err": "#f7768e", "--v-sel": "#33467c", "--v-font": "var(--font-jetbrains)", "--v-fs": "13px", "--v-radius": "4px",
} as React.CSSProperties;

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={fontVars}>
      <div className="vault fixed inset-0 overflow-y-auto" style={VARS} data-cursor-blink="true">
        <div className="flex min-h-full items-center justify-center p-4">{children}</div>
      </div>
    </div>
  );
}
