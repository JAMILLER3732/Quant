import type { ThemeColors } from "./themes";
import type { LangId } from "./lang";

export type DashboardWidget = { id: string; visible: boolean };

export type Prefs = {
  theme: string;
  colorOverrides: Partial<ThemeColors>;
  font: string;
  fontSize: number;
  lineHeight: number;
  density: "compact" | "cozy" | "comfortable";
  radius: number;
  lang: LangId;
  naming: "snake" | "kebab" | "camel" | "pascal";
  ligatures: boolean;
  showLineNumbers: boolean;
  showStatusBar: boolean;
  showSidebar: boolean;
  showTabs: boolean;
  showBreadcrumbs: boolean;
  sidebarWidth: number;
  cursorBlink: boolean;
  scanlines: boolean;
  glow: boolean;
  animations: boolean;
  currency: string;
  pnlDecimals: number;
  dateFormat: "iso" | "us" | "eu" | "relative";
  landing: string;
  defaultEntryKind: string;
  confirmDeletes: boolean;
  autosaveDrafts: boolean;
  editorWrap: boolean;
  editorMode: "split" | "write" | "preview";
  vimNav: boolean;
  dashboardWidgets: DashboardWidget[];
  journalView: "list" | "cards" | "timeline";
  experimentColumns: string[];
  // Plain-English labels and buttons; code stays as decoration.
  plainMode: boolean;
  // How rules typed in plain English are shown: converted to code, or as written.
  rulesView: "code" | "text";
};

export const DASHBOARD_WIDGETS: { id: string; label: string }[] = [
  { id: "motd", label: "Message of the day" },
  { id: "stats", label: "Workspace counters" },
  { id: "pipeline", label: "Pipeline funnel" },
  { id: "leaderboard", label: "Experiment leaderboard" },
  { id: "recent-entries", label: "Recent journal entries" },
  { id: "pinned", label: "Pinned items" },
  { id: "activity", label: "Activity log" },
  { id: "verdicts", label: "Verdict breakdown" },
];

export const DEFAULT_PREFS: Prefs = {
  theme: "tokyo-night",
  colorOverrides: {},
  font: "jetbrains",
  fontSize: 13,
  lineHeight: 1.55,
  density: "cozy",
  radius: 4,
  lang: "python",
  naming: "snake",
  ligatures: true,
  showLineNumbers: true,
  showStatusBar: true,
  showSidebar: true,
  showTabs: true,
  showBreadcrumbs: true,
  sidebarWidth: 260,
  cursorBlink: true,
  scanlines: false,
  glow: false,
  animations: true,
  currency: "USD",
  pnlDecimals: 0,
  dateFormat: "iso",
  landing: "/vault",
  defaultEntryKind: "note",
  confirmDeletes: true,
  autosaveDrafts: true,
  editorWrap: true,
  editorMode: "split",
  vimNav: false,
  dashboardWidgets: DASHBOARD_WIDGETS.map((w) => ({ id: w.id, visible: true })),
  journalView: "list",
  experimentColumns: ["net_pnl", "trades", "win_rate", "profit_factor", "sharpe", "max_drawdown"],
  plainMode: true,
  rulesView: "code",
};

export function mergePrefs(stored: Partial<Prefs> | null | undefined): Prefs {
  const p = { ...DEFAULT_PREFS, ...(stored ?? {}) } as Prefs;
  // Make sure newly-added widgets show up for users with an older saved order.
  const ws = Array.isArray(p.dashboardWidgets) ? [...p.dashboardWidgets] : [];
  for (const w of DEFAULT_PREFS.dashboardWidgets) if (!ws.some((x) => x.id === w.id)) ws.push(w);
  p.dashboardWidgets = ws.filter((w) => DASHBOARD_WIDGETS.some((d) => d.id === w.id));
  p.colorOverrides = p.colorOverrides ?? {};
  return p;
}
