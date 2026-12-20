import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { sql } from "@/lib/db/client";
import { ensureSchema } from "@/lib/vault/bootstrap";
import { PROVIDERS, providerById, type FeedStatus } from "./providers";
import { lseCred, lseQuote, lseResolve, lseUsage } from "./lse";

/* ---------------- secrets ---------------- */
function encKey(): Buffer {
  const secret = process.env.VAULT_SECRET || (process.env.ADMIN_PASSWORD ? `vault:${process.env.ADMIN_PASSWORD}` : "");
  if (!secret) throw new Error("Set VAULT_SECRET on the server before linking keys.");
  return createHash("sha256").update("terminal-feeds:" + secret).digest();
}
export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", encKey(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}
function decrypt(enc: string): string {
  const [iv, tag, body] = enc.split(".").map((s) => Buffer.from(s, "base64url"));
  const d = createDecipheriv("aes-256-gcm", encKey(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString("utf8");
}
export const hint = (s: string) => (s.length <= 4 ? "••••" : "••••" + s.slice(-4));

/* ---------------- storage ---------------- */
type Row = {
  slug: string; provider: string; label: string; config: Record<string, string>; secret_enc: string | null; secret_hint: string | null;
  enabled: boolean; last_ok: boolean | null; last_detail: string | null; last_at: Date | null;
};

export async function listRows(): Promise<Row[]> {
  await ensureSchema();
  return (await sql()`SELECT slug, provider, label, config, secret_enc, secret_hint, enabled, last_ok, last_detail, last_at FROM vault_terminal_feeds ORDER BY provider, slug`) as unknown as Row[];
}
async function getRow(slug: string): Promise<Row | null> {
  await ensureSchema();
  const r = (await sql()`SELECT slug, provider, label, config, secret_enc, secret_hint, enabled, last_ok, last_detail, last_at FROM vault_terminal_feeds WHERE slug = ${slug}`) as unknown as Row[];
  return r[0] ?? null;
}

/** Every provider (free ones included) with its saved state; never secrets. */
export async function statuses(): Promise<FeedStatus[]> {
  const rows = await listRows();
  const out: FeedStatus[] = [];
  const view = (r: Row): FeedStatus => ({
    slug: r.slug, provider: r.provider, label: r.label, config: r.config ?? {}, has_secret: !!r.secret_enc, secret_hint: r.secret_hint,
    enabled: r.enabled, last_ok: r.last_ok, last_detail: r.last_detail, last_at: r.last_at ? new Date(r.last_at).toISOString() : null, saved: true,
  });
  for (const p of PROVIDERS) {
    if (p.id === "custom") continue;
    const r = rows.find((x) => x.slug === p.id);
    if (r) out.push(view(r));
    else out.push({ slug: p.id, provider: p.id, label: p.name, config: {}, has_secret: false, secret_hint: null, enabled: p.free, last_ok: null, last_detail: null, last_at: null, saved: false });
  }
  for (const r of rows.filter((x) => x.provider === "custom")) out.push(view(r));
  return out;
}

export async function saveFeed(memberId: number, input: { slug?: string; provider: string; values: Record<string, string>; enabled?: boolean }) {
  const p = providerById(input.provider);
  if (!p) throw new Error("Unknown provider.");
  const slug = p.id === "custom" ? (input.slug && /^custom-[a-z0-9-]{1,40}$/.test(input.slug) ? input.slug : `custom-${randomBytes(4).toString("hex")}`) : p.id;
  const prev = await getRow(slug);
  const config: Record<string, string> = { ...(prev?.config ?? {}) };
  let secret_enc = prev?.secret_enc ?? null;
  let secret_hint = prev?.secret_hint ?? null;
  for (const f of p.fields) {
    const v = input.values[f.k];
    if (v === undefined) continue;
    const s = String(v).trim();
    if (f.secret) {
      if (s) { secret_enc = encrypt(s.slice(0, 4000)); secret_hint = hint(s); }
    } else if (f.options && s && !f.options.includes(s)) throw new Error(`${f.label} must be one of ${f.options.join(", ")}.`);
    else config[f.k] = s.slice(0, 2000);
  }
  if (p.id === "custom") {
    if (!/^https:\/\//i.test(config.url ?? "")) throw new Error("The URL must start with https://");
    if (config.header && !/^[A-Za-z0-9-]{1,60}$/.test(config.header)) throw new Error("The header name can only hold letters, digits and dashes.");
  }
  const label = p.id === "custom" ? config.label || "Custom API" : p.name;
  const enabled = input.enabled ?? prev?.enabled ?? true;
  await sql()`
    INSERT INTO vault_terminal_feeds (slug, provider, label, config, secret_enc, secret_hint, enabled, updated_by, updated_at)
    VALUES (${slug}, ${p.id}, ${label}, ${sql().json(config)}, ${secret_enc}, ${secret_hint}, ${enabled}, ${memberId}, now())
    ON CONFLICT (slug) DO UPDATE SET label = EXCLUDED.label, config = EXCLUDED.config, secret_enc = EXCLUDED.secret_enc,
      secret_hint = EXCLUDED.secret_hint, enabled = EXCLUDED.enabled, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  CACHE.clear();
  return slug;
}

export async function deleteFeed(slug: string) {
  await ensureSchema();
  await sql()`DELETE FROM vault_terminal_feeds WHERE slug = ${slug}`;
  CACHE.clear();
}

async function markStatus(slug: string, provider: string, ok: boolean, detail: string) {
  const p = providerById(provider);
  await sql()`
    INSERT INTO vault_terminal_feeds (slug, provider, label, last_ok, last_detail, last_at, enabled)
    VALUES (${slug}, ${provider}, ${p?.name ?? slug}, ${ok}, ${detail.slice(0, 300)}, now(), true)
    ON CONFLICT (slug) DO UPDATE SET last_ok = EXCLUDED.last_ok, last_detail = EXCLUDED.last_detail, last_at = now()`;
}

/* ---------------- http ---------------- */
export class HttpError extends Error {
  constructor(public status: number, msg: string) { super(msg); }
}
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

export async function get(url: string, headers: Record<string, string> = {}, opts: { text?: boolean; redirect?: RequestRedirect } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json, text/csv, */*", ...headers }, signal: ctrl.signal, redirect: opts.redirect ?? "follow", cache: "no-store" });
    if (!r.ok) throw new HttpError(r.status, `HTTP ${r.status}`);
    return opts.text ? await r.text() : await r.json();
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw new Error("Timed out after 12 s.");
    throw e;
  } finally {
    clearTimeout(t);
  }
}

function privateIp(ip: string) {
  if (isIP(ip) === 6) {
    const s = ip.toLowerCase();
    if (s.startsWith("::ffff:")) return privateIp(s.slice(7));
    return s === "::1" || s === "::" || s.startsWith("fc") || s.startsWith("fd") || s.startsWith("fe80");
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/** A custom URL may only point at a public HTTPS host. */
async function checkPublicUrl(raw: string): Promise<URL> {
  const u = new URL(raw);
  if (u.protocol !== "https:") throw new Error("Only https:// URLs are allowed.");
  if (u.username || u.password) throw new Error("Put credentials in the key field, not the URL.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => privateIp(a.address))) throw new Error("That host is private or local; only public hosts are allowed.");
  return u;
}

/* ---------------- parsers ---------------- */
type Pt = [string, number];

function csvRows(text: string): string[][] {
  return text.trim().split(/\r?\n/).map((l) => l.split(",").map((c) => c.replace(/^"|"$/g, "").trim()));
}

async function treasury() {
  const yr = new Date().getUTCFullYear();
  const url = (y: number) => `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${y}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${y}&page&_format=csv`;
  let rows = csvRows(await get(url(yr), {}, { text: true }));
  if (rows.length < 8) rows = [...rows, ...csvRows(await get(url(yr - 1), {}, { text: true })).slice(1)];
  const head = rows[0];
  const i2 = head.indexOf("2 Yr");
  if (i2 < 0) throw new Error("No 2 Yr column in the Treasury file.");
  const toIso = (d: string) => { const [m, dd, y] = d.split("/"); return `${y}-${m}-${dd}`; };
  const body = rows.slice(1).filter((r) => r[0] && r[i2]);
  const y2: Pt[] = body.map((r) => [toIso(r[0]), Number(r[i2])] as Pt).filter((p) => Number.isFinite(p[1])).sort((a, b) => a[0].localeCompare(b[0]));
  const last = body.sort((a, b) => toIso(b[0]).localeCompare(toIso(a[0])))[0];
  const curve = head.slice(1).map((t, i) => ({ tenor: t, y: Number(last[i + 1]) })).filter((c) => c.tenor && Number.isFinite(c.y) && last[head.indexOf(c.tenor)] !== "");
  return { y2: y2.slice(-30), curve, date: toIso(last[0]) };
}

async function effr() {
  const j = await get("https://markets.newyorkfed.org/api/rates/unsecured/effr/last/30.json");
  const pts: Pt[] = (j.refRates ?? []).map((r: { effectiveDate: string; percentRate: number | string }) => [r.effectiveDate, Number(r.percentRate)] as Pt).sort((a: Pt, b: Pt) => a[0].localeCompare(b[0]));
  if (!pts.length) throw new Error("No rates returned.");
  return { effr: pts };
}

async function ofr() {
  const rows = csvRows(await get("https://www.financialresearch.gov/financial-stress-index/data/fsi.csv", {}, { text: true }));
  const pts: Pt[] = rows.slice(1).map((r) => [r[0], Number(r[1])] as Pt).filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p[0]) && Number.isFinite(p[1])).sort((a, b) => a[0].localeCompare(b[0]));
  if (!pts.length) throw new Error("No rows in the stress file.");
  return { fsi: pts.slice(-30) };
}

type CalEvent = { ts: string; title: string; impact: string; forecast: string; previous: string };
async function calendar() {
  const out: CalEvent[] = [];
  for (const [u, optional] of [["https://nfs.faireconomy.media/ff_calendar_thisweek.json", false], ["https://nfs.faireconomy.media/ff_calendar_nextweek.json", true]] as const) {
    try {
      const ev = await get(u);
      for (const e of Array.isArray(ev) ? ev : [])
        if (e.country === "USD" && (e.impact === "High" || e.impact === "Medium"))
          out.push({ ts: new Date(e.date).toISOString(), title: String(e.title ?? ""), impact: e.impact, forecast: String(e.forecast ?? ""), previous: String(e.previous ?? "") });
    } catch (err) {
      if (!optional) throw err;
    }
  }
  const seen = new Set<string>();
  return { events: out.sort((a, b) => a.ts.localeCompare(b.ts)).filter((e) => (seen.has(e.ts + e.title) ? false : (seen.add(e.ts + e.title), true))) };
}

type Headline = { t: string; title: string; source: string; url: string };
async function gdelt() {
  const q = encodeURIComponent('(nasdaq OR "s&p 500" OR "federal reserve" OR treasury OR stocks) sourcelang:english');
  const j = await get(`https://api.gdeltproject.org/api/v2/doc/doc?query=${q}&mode=artlist&format=json&maxrecords=40&sort=datedesc&timespan=1d`);
  const items: Headline[] = (j.articles ?? []).map((a: { seendate: string; title: string; domain: string; url: string }) => {
    const s = a.seendate ?? "";
    const iso = s.length >= 15 ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(9, 11)}:${s.slice(11, 13)}:${s.slice(13, 15)}Z` : new Date().toISOString();
    return { t: iso, title: a.title, source: a.domain, url: a.url };
  });
  return { items, source: "GDELT" };
}

async function yahoo() {
  const out: Record<string, { last: number; prev: number; at: string }> = {};
  const lse = await lseCred().catch(() => null);
  if (lse) {
    try {
      for (const sym of ["NQ", "ES"]) {
        const q = await lseQuote(lse, sym);
        out[sym] = { last: q.last, prev: q.prev, at: new Date(q.at).toISOString() };
      }
      return { quotes: out, source: "LSE" };
    } catch { /* fall back to Yahoo below */ }
  }
  for (const [sym, code] of [["NQ", "NQ=F"], ["ES", "ES=F"]]) {
    const j = await get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(code)}?interval=1m&range=1d`);
    const m = j?.chart?.result?.[0]?.meta;
    if (!m) throw new Error(`No quote for ${code}.`);
    out[sym] = { last: Number(m.regularMarketPrice), prev: Number(m.chartPreviousClose ?? m.previousClose), at: new Date((m.regularMarketTime ?? Date.now() / 1000) * 1000).toISOString() };
  }
  return { quotes: out };
}

async function fred(key: string) {
  const series = { VIXCLS: "VIX", DGS10: "10-year", T10Y2Y: "2s10s", DTWEXBGS: "Dollar index", BAMLH0A0HYM2: "High-yield spread" } as const;
  const out: Record<string, { label: string; pts: Pt[] }> = {};
  for (const [id, label] of Object.entries(series)) {
    const q = new URLSearchParams({ series_id: id, api_key: key, file_type: "json", sort_order: "desc", limit: "10" });
    const j = await get("https://api.stlouisfed.org/fred/series/observations?" + q);
    out[id] = { label, pts: (j.observations ?? []).filter((o: { value: string }) => o.value !== ".").map((o: { date: string; value: string }) => [o.date, Number(o.value)] as Pt).reverse() };
  }
  return { series: out };
}

async function finnhub(key: string) {
  const rows = await get("https://finnhub.io/api/v1/news?category=general", { "X-Finnhub-Token": key });
  if (!Array.isArray(rows)) throw new Error("Unexpected reply.");
  const items: Headline[] = rows.slice(0, 50).map((r: { datetime: number; headline: string; source: string; url: string }) => ({ t: new Date(r.datetime * 1000).toISOString(), title: r.headline, source: r.source, url: r.url }));
  return { items, source: "Finnhub" };
}

async function tradier(key: string, env: string) {
  const base = env === "sandbox" ? "https://sandbox.tradier.com" : "https://api.tradier.com";
  const j = await get(`${base}/v1/markets/quotes?symbols=QQQ,SPX`, { Authorization: `Bearer ${key}` });
  const q = j?.quotes?.quote;
  const list = Array.isArray(q) ? q : q ? [q] : [];
  return { quotes: list.map((x: { symbol: string; last: number; change: number }) => ({ symbol: x.symbol, last: x.last, change: x.change })) };
}

async function polygon(key: string) {
  const j = await get(`https://api.polygon.io/v3/snapshot/options/QQQ?limit=1&apiKey=${encodeURIComponent(key)}`);
  const n = (j.results ?? []).length;
  if (!n) throw new Error("The key works but returned no option contracts (a plan without options?).");
  return { ok: true };
}

async function lseTest(key: string, config: Record<string, string>) {
  const u = await lseUsage(key);
  const nq = await lseResolve({ key, config }, "NQ").then((r) => r.symbol).catch((e) => `not found (${describe(e)})`);
  return { ...u, nq };
}

async function claudeTest(key: string) {
  const j = await get("https://api.anthropic.com/v1/models?limit=5", { "x-api-key": key, "anthropic-version": "2023-06-01" });
  return { models: (j.data ?? []).map((m: { id: string }) => m.id) };
}
async function geminiTest(key: string) {
  const j = await get("https://generativelanguage.googleapis.com/v1beta/models?pageSize=5", { "x-goog-api-key": key });
  return { models: (j.models ?? []).map((m: { name: string }) => m.name) };
}

async function custom(row: Row, key: string | null) {
  const u = await checkPublicUrl(row.config.url ?? "");
  const headers: Record<string, string> = {};
  if (key) headers[row.config.header || "Authorization"] = (row.config.header || "Authorization").toLowerCase() === "authorization" && !/\s/.test(key) ? `Bearer ${key}` : key;
  const text: string = await get(u.toString(), headers, { text: true, redirect: "error" });
  const clipped = text.slice(0, 64_000);
  let json: unknown = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { url: `${u.origin}${u.pathname}`, json: json !== null && text.length <= 64_000 ? json : null, text: json === null ? clipped : null, bytes: text.length };
}

/* ---------------- fetch + cache ---------------- */
const TTL: Record<string, number> = { yahoo: 30_000, gdelt: 15 * 60_000, finnhub: 5 * 60_000, calendar: 60 * 60_000, custom: 60_000 };
const CACHE = new Map<string, { at: number; data: unknown }>();

export type LiveResult = { ok: true; slug: string; data: unknown; at: string } | { ok: false; slug: string; error: string };

export function describe(e: unknown): string {
  if (e instanceof HttpError) return ({ 401: "The key was refused (401).", 403: "Not allowed for this key or plan (403).", 400: "Bad request (400): check the key.", 429: "Rate-limited by the provider (429); try again shortly." } as Record<number, string>)[e.status] ?? `The provider answered HTTP ${e.status}.`;
  if (e instanceof Error && e.message === "fetch failed") return "Couldn't reach the provider (network error). Try again shortly.";
  return e instanceof Error ? e.message : String(e);
}

async function run(slug: string, row: Row | null) {
  const provider = row?.provider ?? slug;
  const p = providerById(provider);
  if (!p) throw new Error("Unknown feed.");
  if (row && !row.enabled) throw new Error("This feed is turned off.");
  let key: string | null = null;
  if (row?.secret_enc) {
    try { key = decrypt(row.secret_enc); } catch { throw new Error("The saved key can't be read (the server secret changed). Enter it again."); }
  }
  if (!p.free && provider !== "custom" && !key) throw new Error("Not connected: add a key in DATA.");
  switch (provider) {
    case "yahoo": return yahoo();
    case "treasury": return treasury();
    case "effr": return effr();
    case "ofr": return ofr();
    case "calendar": return calendar();
    case "gdelt": return gdelt();
    case "fred": return fred(key!);
    case "finnhub": return finnhub(key!);
    case "tradier": return tradier(key!, row?.config.env ?? "live");
    case "polygon": return polygon(key!);
    case "lse": return lseTest(key!, row?.config ?? {});
    case "claude": return claudeTest(key!);
    case "gemini": return geminiTest(key!);
    case "custom": return custom(row!, key);
  }
  throw new Error("Unknown feed.");
}

/** Live data for one feed, cached briefly in this server process. */
export async function live(slug: string, opts: { fresh?: boolean; record?: boolean } = {}): Promise<LiveResult> {
  const row = await getRow(slug);
  const provider = row?.provider ?? slug;
  if (!row && !providerById(slug)) return { ok: false, slug, error: "Unknown feed." };
  const ttl = TTL[provider] ?? 30 * 60_000;
  const hit = CACHE.get(slug);
  if (!opts.fresh && hit && Date.now() - hit.at < ttl) return { ok: true, slug, data: hit.data, at: new Date(hit.at).toISOString() };
  try {
    const data = await run(slug, row);
    CACHE.set(slug, { at: Date.now(), data });
    if (opts.record) await markStatus(slug, provider, true, "Connected.");
    return { ok: true, slug, data, at: new Date().toISOString() };
  } catch (e) {
    const error = describe(e);
    if (opts.record) await markStatus(slug, provider, false, error);
    if (hit) return { ok: true, slug, data: hit.data, at: new Date(hit.at).toISOString() };
    return { ok: false, slug, error };
  }
}

/** Short human summary of a successful test. */
export function summary(provider: string, data: unknown): string {
  const d = data as Record<string, unknown>;
  const lastPt = (pts?: Pt[]) => (pts && pts.length ? pts[pts.length - 1] : null);
  switch (provider) {
    case "yahoo": { const q = d.quotes as Record<string, { last: number }>; return `Connected. NQ ${q.NQ?.last} · ES ${q.ES?.last}`; }
    case "treasury": { const p = lastPt(d.y2 as Pt[]); return p ? `Connected. 2-year ${p[1].toFixed(2)}% on ${p[0]}.` : "Connected."; }
    case "effr": { const p = lastPt(d.effr as Pt[]); return p ? `Connected. EFFR ${p[1].toFixed(2)}% on ${p[0]}.` : "Connected."; }
    case "ofr": { const p = lastPt(d.fsi as Pt[]); return p ? `Connected. Stress ${p[1].toFixed(2)} on ${p[0]}.` : "Connected."; }
    case "calendar": return `Connected. ${(d.events as unknown[]).length} USD events this week and next.`;
    case "gdelt": case "finnhub": return `Connected. ${(d.items as unknown[]).length} headlines.`;
    case "fred": { const v = lastPt((d.series as Record<string, { pts: Pt[] }>).VIXCLS?.pts); return v ? `Connected. VIX ${v[1]} on ${v[0]}.` : "Connected."; }
    case "tradier": return "Connected. " + (d.quotes as { symbol: string; last: number }[]).map((q) => `${q.symbol} ${q.last}`).join(" · ");
    case "polygon": return "Connected, the options snapshot works.";
    case "lse": return `Connected. Plan ${d.plan}, ${d.calls_per_minute ?? "?"} calls a minute. NQ reads from ${d.nq}.`;
    case "claude": case "gemini": return `Connected. ${(d.models as string[]).length} models available.`;
    case "custom": return `Connected. ${(d as { bytes: number }).bytes.toLocaleString()} bytes from ${(d as { url: string }).url}.`;
  }
  return "Connected.";
}

/** Server-side only: the decrypted key and config of a linked feed, or null when it isn't linked. */
export async function credentials(slug: string): Promise<{ key: string; config: Record<string, string> } | null> {
  const row = await getRow(slug);
  if (!row || !row.enabled || !row.secret_enc) return null;
  try {
    return { key: decrypt(row.secret_enc), config: row.config ?? {} };
  } catch {
    return null;
  }
}
