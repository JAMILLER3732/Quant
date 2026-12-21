// Data providers the Terminal can connect to. Shared by the browser (to draw
// the Data connections page) and the server (which holds keys and fetches).
// Nothing secret lives here.

export type ProviderField = { k: string; label: string; secret?: boolean; options?: string[]; placeholder?: string };

export type Provider = {
  id: string;
  name: string;
  kind: "prices" | "macro" | "calendar" | "options" | "news" | "ai" | "custom";
  free: boolean; // works without a key
  powers: string;
  signup?: string;
  fields: ProviderField[];
};

export const PROVIDERS: Provider[] = [
  { id: "yahoo", name: "Futures quotes (Yahoo, delayed)", kind: "prices", free: true, powers: "Last NQ and ES prices in the top bar and status line. About 10 minutes behind.", fields: [] },
  { id: "lse", name: "London Strategic Edge", kind: "prices", free: false, signup: "https://londonstrategicedge.com/data", powers: "NQ, ES and stock/ETF candles (1m to 1d) for every function, the NQ/ES quotes in the top bar, and QQQ/SPY/SPX/NDX option chains with Greeks for OPT when Tradier isn't linked. Replaces Yahoo when linked.", fields: [{ k: "key", label: "API key", secret: true }, { k: "sym_nq", label: "NQ symbol on LSE (optional)", placeholder: "found automatically" }, { k: "sym_es", label: "ES symbol on LSE (optional)", placeholder: "found automatically" }] },
  { id: "treasury", name: "U.S. Treasury yields", kind: "macro", free: true, powers: "Daily par yield curve: the 2-year signal, the policy gap and the term structure.", fields: [] },
  { id: "effr", name: "NY Fed effective fed funds", kind: "macro", free: true, powers: "Effective fed funds rate: the policy-gap signal and Economic.", fields: [] },
  { id: "ofr", name: "OFR Financial Stress Index", kind: "macro", free: true, powers: "Daily financial stress: the stress signal and Macro.", fields: [] },
  { id: "calendar", name: "Economic calendar", kind: "calendar", free: true, powers: "This week's high and medium impact USD releases: Calendar and Red folder.", fields: [] },
  { id: "gdelt", name: "GDELT news", kind: "news", free: true, powers: "Market headlines when Finnhub isn't linked. Rate-limited.", fields: [] },
  { id: "fred", name: "FRED", kind: "macro", free: false, signup: "https://fred.stlouisfed.org/docs/api/api_key.html", powers: "VIX, 10-year, 2s10s, dollar index and credit spreads for Macro, Economic and Spectrum.", fields: [{ k: "key", label: "API key", secret: true }] },
  { id: "finnhub", name: "Finnhub", kind: "news", free: false, signup: "https://finnhub.io/register", powers: "Market headlines on the News wire, refreshed every few minutes.", fields: [{ k: "key", label: "API key", secret: true }] },
  { id: "tradier", name: "Tradier", kind: "options", free: false, signup: "https://developer.tradier.com/", powers: "QQQ and SPX quotes and option chains for GEX, levels, expected move and the charm signal.", fields: [{ k: "key", label: "Access token", secret: true }, { k: "env", label: "Account", options: ["live", "sandbox"] }] },
  { id: "polygon", name: "Polygon.io", kind: "options", free: false, signup: "https://polygon.io/dashboard/keys", powers: "QQQ and SPX option chains (needs an options plan).", fields: [{ k: "key", label: "API key", secret: true }] },
  { id: "claude", name: "Claude (Anthropic)", kind: "ai", free: false, signup: "https://platform.claude.com/settings/keys", powers: "The Desk brief (AI): explains the read in plain English; never makes the call.", fields: [{ k: "key", label: "API key", secret: true }, { k: "model", label: "Model", options: ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"] }] },
  { id: "gemini", name: "Gemini (Google)", kind: "ai", free: false, signup: "https://aistudio.google.com/apikey", powers: "The Desk brief (AI) with Google's Gemini.", fields: [{ k: "key", label: "API key", secret: true }] },
  { id: "custom", name: "Custom API", kind: "custom", free: false, powers: "Any HTTPS JSON or CSV endpoint you want on the desk. The key is sent only to that host.", fields: [{ k: "label", label: "Name", placeholder: "My feed" }, { k: "url", label: "URL (https)", placeholder: "https://api.example.com/v1/quote?symbol=NQ" }, { k: "header", label: "Auth header (optional)", placeholder: "Authorization" }, { k: "key", label: "Key / token (optional)", secret: true }] },
];

export const providerById = (id: string) => PROVIDERS.find((p) => p.id === id);

export type FeedStatus = {
  slug: string;
  provider: string;
  label: string;
  config: Record<string, string>;
  has_secret: boolean;
  secret_hint: string | null;
  enabled: boolean;
  last_ok: boolean | null;
  last_detail: string | null;
  last_at: string | null;
  saved: boolean; // false for free feeds that have never been saved
};
