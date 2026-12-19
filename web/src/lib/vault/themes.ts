// Editor-style color themes. Every vault UI color comes from these CSS
// variables, so a theme (plus per-user overrides) restyles everything.

export type ThemeColors = {
  bg: string; // editor background
  bg2: string; // sidebar / chrome
  bg3: string; // panels, inputs, hover
  border: string;
  fg: string;
  muted: string;
  accent: string;
  kw: string; // keyword
  str: string; // string
  num: string; // number
  fn: string; // function name
  type: string; // type / class
  cmt: string; // comment
  ok: string;
  warn: string;
  err: string;
  sel: string; // selection
};

export type Theme = { id: string; label: string; dark: boolean; colors: ThemeColors };

export const COLOR_KEYS: { key: keyof ThemeColors; label: string }[] = [
  { key: "bg", label: "editor.background" },
  { key: "bg2", label: "sideBar.background" },
  { key: "bg3", label: "panel.background" },
  { key: "border", label: "panel.border" },
  { key: "fg", label: "editor.foreground" },
  { key: "muted", label: "descriptionForeground" },
  { key: "accent", label: "focusBorder / accent" },
  { key: "kw", label: "token.keyword" },
  { key: "str", label: "token.string" },
  { key: "num", label: "token.number" },
  { key: "fn", label: "token.function" },
  { key: "type", label: "token.type" },
  { key: "cmt", label: "token.comment" },
  { key: "ok", label: "status.ok" },
  { key: "warn", label: "status.warning" },
  { key: "err", label: "status.error" },
  { key: "sel", label: "editor.selectionBackground" },
];

export const THEMES: Theme[] = [
  { id: "session", label: "Session (default)", dark: true, colors: { bg: "#0b0b0d", bg2: "#141417", bg3: "#1a1a1e", border: "#27272c", fg: "#f2f2f4", muted: "#a3a3ab", accent: "#7aa2ff", kw: "#ff5fa8", str: "#4fe3f0", num: "#f4b740", fn: "#f2f2f4", type: "#4fe3f0", cmt: "#6c6c75", ok: "#41d17d", warn: "#f4b740", err: "#ff5fa8", sel: "#24304a" } },
  { id: "session-light", label: "Session Light", dark: false, colors: { bg: "#f4f4f6", bg2: "#ffffff", bg3: "#f6f6f8", border: "#e2e2e7", fg: "#111114", muted: "#55555d", accent: "#3d6ef0", kw: "#d6337f", str: "#0a8f9e", num: "#b7791f", fn: "#111114", type: "#0a8f9e", cmt: "#8a8a93", ok: "#16a05a", warn: "#b7791f", err: "#d6337f", sel: "#dbe5ff" } },
  { id: "tokyo-night", label: "Tokyo Night", dark: true, colors: { bg: "#1a1b26", bg2: "#16161e", bg3: "#24283b", border: "#2f3549", fg: "#c0caf5", muted: "#737aa2", accent: "#7aa2f7", kw: "#bb9af7", str: "#9ece6a", num: "#ff9e64", fn: "#7aa2f7", type: "#2ac3de", cmt: "#565f89", ok: "#9ece6a", warn: "#e0af68", err: "#f7768e", sel: "#33467c" } },
  { id: "dracula", label: "Dracula", dark: true, colors: { bg: "#282a36", bg2: "#21222c", bg3: "#343746", border: "#44475a", fg: "#f8f8f2", muted: "#9ea8c7", accent: "#bd93f9", kw: "#ff79c6", str: "#f1fa8c", num: "#bd93f9", fn: "#50fa7b", type: "#8be9fd", cmt: "#6272a4", ok: "#50fa7b", warn: "#ffb86c", err: "#ff5555", sel: "#44475a" } },
  { id: "monokai", label: "Monokai Pro", dark: true, colors: { bg: "#2d2a2e", bg2: "#221f22", bg3: "#363337", border: "#403e41", fg: "#fcfcfa", muted: "#939293", accent: "#ffd866", kw: "#ff6188", str: "#ffd866", num: "#ab9df2", fn: "#a9dc76", type: "#78dce8", cmt: "#727072", ok: "#a9dc76", warn: "#fc9867", err: "#ff6188", sel: "#5b595c" } },
  { id: "one-dark", label: "One Dark Pro", dark: true, colors: { bg: "#282c34", bg2: "#21252b", bg3: "#2c313a", border: "#3e4451", fg: "#abb2bf", muted: "#7f848e", accent: "#61afef", kw: "#c678dd", str: "#98c379", num: "#d19a66", fn: "#61afef", type: "#e5c07b", cmt: "#5c6370", ok: "#98c379", warn: "#e5c07b", err: "#e06c75", sel: "#3e4451" } },
  { id: "nord", label: "Nord", dark: true, colors: { bg: "#2e3440", bg2: "#272c36", bg3: "#3b4252", border: "#434c5e", fg: "#d8dee9", muted: "#8f9bb3", accent: "#88c0d0", kw: "#81a1c1", str: "#a3be8c", num: "#b48ead", fn: "#88c0d0", type: "#8fbcbb", cmt: "#616e88", ok: "#a3be8c", warn: "#ebcb8b", err: "#bf616a", sel: "#434c5e" } },
  { id: "gruvbox", label: "Gruvbox Dark", dark: true, colors: { bg: "#282828", bg2: "#1d2021", bg3: "#32302f", border: "#504945", fg: "#ebdbb2", muted: "#a89984", accent: "#fabd2f", kw: "#fb4934", str: "#b8bb26", num: "#d3869b", fn: "#fabd2f", type: "#83a598", cmt: "#928374", ok: "#b8bb26", warn: "#fe8019", err: "#fb4934", sel: "#504945" } },
  { id: "catppuccin", label: "Catppuccin Mocha", dark: true, colors: { bg: "#1e1e2e", bg2: "#181825", bg3: "#313244", border: "#45475a", fg: "#cdd6f4", muted: "#9399b2", accent: "#cba6f7", kw: "#cba6f7", str: "#a6e3a1", num: "#fab387", fn: "#89b4fa", type: "#f9e2af", cmt: "#6c7086", ok: "#a6e3a1", warn: "#f9e2af", err: "#f38ba8", sel: "#45475a" } },
  { id: "solarized-dark", label: "Solarized Dark", dark: true, colors: { bg: "#002b36", bg2: "#00222b", bg3: "#073642", border: "#0e4552", fg: "#93a1a1", muted: "#657b83", accent: "#268bd2", kw: "#859900", str: "#2aa198", num: "#d33682", fn: "#268bd2", type: "#b58900", cmt: "#586e75", ok: "#859900", warn: "#b58900", err: "#dc322f", sel: "#0e4552" } },
  { id: "github-dark", label: "GitHub Dark", dark: true, colors: { bg: "#0d1117", bg2: "#010409", bg3: "#161b22", border: "#30363d", fg: "#e6edf3", muted: "#8d96a0", accent: "#2f81f7", kw: "#ff7b72", str: "#a5d6ff", num: "#79c0ff", fn: "#d2a8ff", type: "#ffa657", cmt: "#8b949e", ok: "#3fb950", warn: "#d29922", err: "#f85149", sel: "#264f78" } },
  { id: "ayu-mirage", label: "Ayu Mirage", dark: true, colors: { bg: "#1f2430", bg2: "#191e2a", bg3: "#232834", border: "#33415e", fg: "#cbccc6", muted: "#8a9199", accent: "#ffcc66", kw: "#ffa759", str: "#bae67e", num: "#d4bfff", fn: "#ffd580", type: "#73d0ff", cmt: "#5c6773", ok: "#bae67e", warn: "#ffd580", err: "#ff3333", sel: "#34455a" } },
  { id: "synthwave", label: "SynthWave '84", dark: true, colors: { bg: "#262335", bg2: "#1e1a2e", bg3: "#2a2139", border: "#495495", fg: "#ffffff", muted: "#a99bc9", accent: "#ff7edb", kw: "#fede5d", str: "#ff8b39", num: "#f97e72", fn: "#36f9f6", type: "#fe4450", cmt: "#848bbd", ok: "#72f1b8", warn: "#fede5d", err: "#fe4450", sel: "#463465" } },
  { id: "matrix", label: "Matrix (phosphor)", dark: true, colors: { bg: "#020a02", bg2: "#000500", bg3: "#061806", border: "#0f3d0f", fg: "#33ff66", muted: "#1f9a3f", accent: "#00ff41", kw: "#7dff9a", str: "#b6ffc6", num: "#00ff41", fn: "#5cff85", type: "#a8ff60", cmt: "#167a2e", ok: "#00ff41", warn: "#d4ff00", err: "#ff3b3b", sel: "#0f3d0f" } },
  { id: "amber", label: "Amber CRT", dark: true, colors: { bg: "#0f0900", bg2: "#0a0600", bg3: "#1c1200", border: "#3d2800", fg: "#ffb000", muted: "#b07800", accent: "#ffcc00", kw: "#ffd24d", str: "#ffe28a", num: "#ffcc00", fn: "#ffbf33", type: "#ffd966", cmt: "#7a5200", ok: "#ffcc00", warn: "#ff8800", err: "#ff4d00", sel: "#3d2800" } },
  { id: "github-light", label: "GitHub Light", dark: false, colors: { bg: "#ffffff", bg2: "#f6f8fa", bg3: "#eef1f4", border: "#d0d7de", fg: "#1f2328", muted: "#656d76", accent: "#0969da", kw: "#cf222e", str: "#0a3069", num: "#0550ae", fn: "#8250df", type: "#953800", cmt: "#6e7781", ok: "#1a7f37", warn: "#9a6700", err: "#cf222e", sel: "#b6e3ff" } },
  { id: "solarized-light", label: "Solarized Light", dark: false, colors: { bg: "#fdf6e3", bg2: "#eee8d5", bg3: "#f5efdc", border: "#d9d2c2", fg: "#586e75", muted: "#839496", accent: "#268bd2", kw: "#859900", str: "#2aa198", num: "#d33682", fn: "#268bd2", type: "#b58900", cmt: "#93a1a1", ok: "#859900", warn: "#b58900", err: "#dc322f", sel: "#e6dfc8" } },
];

export function themeById(id: string | undefined): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

export const FONTS: { id: string; label: string; cssVar: string }[] = [
  { id: "jetbrains", label: "JetBrains Mono", cssVar: "--font-jetbrains" },
  { id: "fira", label: "Fira Code", cssVar: "--font-fira" },
  { id: "plex", label: "IBM Plex Mono", cssVar: "--font-plex" },
  { id: "source", label: "Source Code Pro", cssVar: "--font-source" },
  { id: "space", label: "Space Mono", cssVar: "--font-space" },
  { id: "geist", label: "Geist Mono", cssVar: "--font-geist-mono" },
  { id: "system", label: "System monospace", cssVar: "" },
];
