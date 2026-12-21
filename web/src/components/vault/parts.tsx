"use client";

import Link from "next/link";
import { useState } from "react";
import type { CustomField, MetricDef, ResourceKey } from "@/lib/vault/config";
import { api, useFetch } from "@/lib/vault/client";
import type { Activity } from "@/lib/vault/types";
import Markdown from "./Markdown";
import { caseName } from "@/lib/vault/lang";
import { useVault, type Formatters } from "./VaultContext";
import { Avatar, Btn, Chip, Field, Input, K, N, P, S, Select, Textarea, Toggle, useSay } from "./ui";

/* ---------- metric formatting ---------- */
export function formatMetric(fmt: Formatters, def: MetricDef | undefined, v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  switch (def?.format) {
    case "money":
      return fmt.money(n);
    case "pct":
      return fmt.pct(n);
    case "int":
      return fmt.num(n, 0);
    case "ratio":
      return fmt.num(n, 2);
    default:
      return fmt.num(n, 4);
  }
}

export function metricTone(def: MetricDef | undefined, v: unknown): string | undefined {
  const n = Number(v);
  if (v === null || v === undefined || !Number.isFinite(n)) return undefined;
  if (def?.format === "money" || def?.key === "net_pnl") return n > 0 ? "text-v-ok" : n < 0 ? "text-v-err" : undefined;
  if (def?.key === "sharpe" || def?.key === "sortino") return n >= 1 ? "text-v-ok" : n < 0 ? "text-v-err" : undefined;
  if (def?.key === "profit_factor") return n >= 1.3 ? "text-v-ok" : n < 1 ? "text-v-err" : "text-v-warn";
  return undefined;
}

/* ---------- custom fields ---------- */
export function CustomFieldsForm({
  resource,
  value,
  onChange,
}: {
  resource: ResourceKey;
  value: Record<string, unknown>;
  onChange: (v: Record<string, unknown>) => void;
}) {
  const { config } = useVault();
  const fields = config.customFields[resource] ?? [];
  if (!fields.length) return null;
  const set = (k: string, v: unknown) => onChange({ ...value, [k]: v });
  return (
    <div className="grid gap-v sm:grid-cols-2">
      {fields.map((f) => (
        <Field key={f.key} label={f.label} type={f.type + (f.required ? "!" : "?")} hint={f.help} className={f.type === "longtext" ? "sm:col-span-2" : undefined}>
          <CustomInput field={f} value={value?.[f.key]} onChange={(v) => set(f.key, v)} />
        </Field>
      ))}
    </div>
  );
}

function CustomInput({ field, value, onChange }: { field: CustomField; value: unknown; onChange: (v: unknown) => void }) {
  switch (field.type) {
    case "longtext":
      return <Textarea rows={4} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
    case "number":
      return <Input type="number" step="any" value={value === undefined || value === null ? "" : String(value)} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />;
    case "select":
      return <Select value={String(value ?? "")} onChange={onChange} options={field.options ?? []} placeholder="—" />;
    case "multiselect": {
      const arr = Array.isArray(value) ? (value as string[]) : [];
      return (
        <div className="flex flex-wrap gap-1">
          {(field.options ?? []).map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => onChange(arr.includes(o) ? arr.filter((x) => x !== o) : [...arr, o])}
              className={`v-tap rounded-v border px-1.5 text-xs ${arr.includes(o) ? "border-v-accent text-v-accent" : "border-v-border text-v-muted"}`}
            >
              {o}
            </button>
          ))}
        </div>
      );
    }
    case "bool":
      return <Toggle checked={!!value} onChange={onChange} label={value ? "true" : "false"} />;
    case "date":
      return <Input type="date" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
    case "url":
      return <Input type="url" placeholder="https://" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
    default:
      return <Input value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
  }
}

export function missingRequired(fields: CustomField[], value: Record<string, unknown>): string | null {
  for (const f of fields) {
    if (!f.required) continue;
    const v = value?.[f.key];
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) return `${f.label} is required.`;
  }
  return null;
}

export function CustomFieldsView({ resource, value }: { resource: ResourceKey; value: Record<string, unknown> }) {
  const { config, lang } = useVault();
  const fields = (config.customFields[resource] ?? []).filter((f) => value?.[f.key] !== undefined && value?.[f.key] !== "" && value?.[f.key] !== null);
  if (!fields.length) return null;
  return (
    <div className="space-y-1 text-xs">
      {fields.map((f) => {
        const v = value[f.key];
        return (
          <div key={f.key} className="flex gap-1 flex-wrap">
            <span className="text-v-accent">{f.key}</span>
            <P>{lang.assign}</P>
            {f.type === "longtext" ? (
              <div className="w-full pl-4"><Markdown>{String(v)}</Markdown></div>
            ) : f.type === "url" ? (
              <a className="text-v-str underline" href={String(v)} target="_blank" rel="noreferrer">{lang.str(String(v))}</a>
            ) : f.type === "number" ? (
              <N>{String(v)}</N>
            ) : f.type === "bool" ? (
              <K>{lang.bool(!!v)}</K>
            ) : Array.isArray(v) ? (
              <span>[{(v as string[]).map((x, i) => <span key={x}>{i > 0 && ", "}<S>{lang.str(x)}</S></span>)}]</span>
            ) : (
              <S>{lang.str(String(v))}</S>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ---------- key/value parameter editor ---------- */
type ParamRow = { k: string; text: string; v: unknown };

function parseParam(s: string): unknown {
  if (s === "true") return true;
  if (s === "false") return false;
  if (s.trim() !== "" && !isNaN(Number(s))) return Number(s);
  if (/^[[{]/.test(s.trim())) {
    try { return JSON.parse(s); } catch { return s; }
  }
  return s;
}
const paramRows = (value: Record<string, unknown>): ParamRow[] => Object.entries(value).map(([k, v]) => ({ k, v, text: typeof v === "string" ? v : JSON.stringify(v) }));

export function ParamsEditor({ value, onChange }: { value: Record<string, unknown>; onChange: (v: Record<string, unknown>) => void }) {
  const [raw, setRaw] = useState(false);
  const say = useSay();
  const plain = useVault().prefs.plainMode;
  const [text, setText] = useState(() => JSON.stringify(value ?? {}, null, 2));
  const [err, setErr] = useState<string | null>(null);
  // Rows keep what was typed ("0.", a name shared for a moment with another row);
  // the record only gets the parsed result. They reload when the value is changed elsewhere.
  const sig = JSON.stringify(value ?? {});
  const [st, setSt] = useState(() => ({ sig, rows: paramRows(value ?? {}) }));
  if (st.sig !== sig) setSt({ sig, rows: paramRows(value ?? {}) });
  const rows = st.rows;
  const commit = (next: ParamRow[]) => {
    const o = Object.fromEntries(next.filter((r) => r.k.trim()).map((r) => [r.k, r.v]));
    setSt({ sig: JSON.stringify(o), rows: next });
    onChange(o);
  };
  const edit = (i: number, p: Partial<ParamRow>) => commit(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const twice = rows.find((r, i) => r.k.trim() && rows.findIndex((x) => x.k === r.k) !== i);
  return (
    <div className="space-y-1">
      <div className="flex justify-end">
        {!plain && (
        <button
          type="button"
          className="v-tap text-[11px] text-v-muted hover:text-v-accent"
          onClick={() => {
            if (!raw) setText(JSON.stringify(value ?? {}, null, 2));
            setRaw(!raw);
            setErr(null);
          }}
        >
          {raw ? "table view" : "edit as JSON"}
        </button>
        )}
      </div>
      {raw ? (
        <>
          <Textarea
            rows={8}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              try {
                const o = JSON.parse(e.target.value);
                if (typeof o !== "object" || Array.isArray(o) || o === null) throw new Error("must be an object");
                onChange(o);
                setErr(null);
              } catch (x) {
                setErr(x instanceof Error ? x.message : "invalid JSON");
              }
            }}
          />
          {err && <div className="text-[11px] text-v-err">SyntaxError: {err}</div>}
        </>
      ) : (
        <>
          {plain && (
            <div className="grid grid-cols-[1fr_auto_1.4fr_auto] gap-1 text-[11px] text-v-muted">
              <span>Setting (any words)</span>
              <span />
              <span>Value</span>
              <span className="w-4" />
            </div>
          )}
          {rows.length === 0 && plain && <div className="text-[11px] text-v-cmt">e.g. “opening range minutes” = 30, “ATR filter” = 5</div>}
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1.4fr)_auto] items-center gap-1">
              <Input value={r.k} aria-label="Setting" onChange={(e) => edit(i, { k: e.target.value })} className="text-v-accent" />
              <P>=</P>
              <Input
                value={r.text}
                aria-label={`Value of ${r.k}`}
                onChange={(e) => edit(i, { text: e.target.value, v: parseParam(e.target.value) })}
                className={typeof r.v === "number" ? "text-v-num" : typeof r.v === "boolean" ? "text-v-kw" : "text-v-str"}
              />
              <button type="button" className="v-tap px-1 text-v-muted hover:text-v-err" aria-label={`Remove ${r.k}`} onClick={() => commit(rows.filter((_, j) => j !== i))}>
                ×
              </button>
            </div>
          ))}
          {twice && <div className="text-[11px] text-v-warn">“{twice.k}” is there twice; only the last one is saved.</div>}
          <Btn
            size="sm"
            type="button"
            onClick={() => {
              let i = rows.length + 1;
              const base = say("param_", "setting ");
              while (rows.some((r) => r.k === `${base}${i}`)) i++;
              commit([...rows, { k: `${base}${i}`, text: "", v: "" }]);
            }}
          >
            {say("+ param", "+ add setting")}
          </Btn>
        </>
      )}
    </div>
  );
}

export function ParamsView({ params }: { params: Record<string, unknown> }) {
  const { lang, prefs } = useVault();
  const e = Object.entries(params ?? {});
  if (!e.length) return <span className="text-xs text-v-cmt">{lang.comment} no parameters</span>;
  return (
    <div className="text-xs space-y-0.5">
      {e.map(([k, v]) => (
        <div key={k}>
          <span className="text-v-accent" title={k}>{caseName(k, prefs.naming)}</span>
          <P>{lang.assign}</P>
          {typeof v === "number" ? <N>{v}</N> : typeof v === "boolean" ? <K>{lang.bool(v)}</K> : typeof v === "string" ? <S>{lang.str(v)}</S> : <span className="text-v-type">{JSON.stringify(v)}</span>}
        </div>
      ))}
    </div>
  );
}

/* ---------- comments ---------- */
type Comment = { id: number; body: string; created_at: string; created_by: number; author: string; avatar_color: string };

export function Comments({ type, id }: { type: string; id: number }) {
  const { me, fmt, toast, isAdmin, confirm } = useVault();
  const say = useSay();
  const { data, reload } = useFetch<{ comments: Comment[] }>(`comments?type=${type}&id=${id}`);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const post = async () => {
    if (!body.trim()) return;
    setBusy(true);
    try {
      await api("comments", { body: { type, id, body } });
      setBody("");
      reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      {(data?.comments ?? []).map((c) => (
        <div key={c.id} className="flex gap-2">
          <Avatar name={c.author} color={c.avatar_color} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[11px] text-v-muted">
              <span className="text-v-fn">@{c.author}</span>
              <span>{fmt.rel(c.created_at)}</span>
              {(c.created_by === me.id || isAdmin) && (
                <button
                  className="v-tap ml-auto hover:text-v-err"
                  onClick={async () => {
                    if (!(await confirm("Delete this comment?"))) return;
                    await api(`comments/${c.id}`, { method: "DELETE" });
                    reload();
                  }}
                >
                  {say("rm", "delete")}
                </button>
              )}
            </div>
            <div className="mt-0.5 rounded-v border border-v-border bg-v-bg px-3 py-2 text-sm">
              <Markdown>{c.body}</Markdown>
            </div>
          </div>
        </div>
      ))}
      <div className="flex gap-2">
        <Avatar name={me.display_name || me.username} color={me.avatar_color} />
        <div className="flex-1 space-y-1">
          <Textarea
            rows={2}
            value={body}
            placeholder="// leave a review comment (markdown, ⌘↵ to post)"
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") post();
            }}
          />
          <div className="flex justify-end">
            <Btn variant="primary" size="sm" disabled={busy || !body.trim()} onClick={post}>
              {say("git commit -m", "post comment")}
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- activity ---------- */
const ACTION_ICON: Record<string, string> = {
  create: "+", update: "~", delete: "-", transition: "→", comment: "✎", join: "★", invite: "✉", configure: "⚙", init: "◆", role: "⚑", disable: "⊘", enable: "✓", revoke: "⊗",
};

export function activityHref(a: Activity): string | null {
  if (!a.target_id) return null;
  switch (a.target_type) {
    case "strategy": return `/vault/strategies/${a.target_id}`;
    case "entry": return `/vault/journal/${a.target_id}`;
    case "experiment": return `/vault/experiments/${a.target_id}`;
    case "dataset": return `/vault/datasets/${a.target_id}`;
    case "library": return `/vault/methodology/${a.target_id}`;
    default: return null;
  }
}

export function ActivityList({ items }: { items: Activity[] }) {
  const { fmt } = useVault();
  if (!items.length) return <div className="text-xs text-v-cmt">{"// git log is empty"}</div>;
  return (
    <div className="space-y-1 text-xs">
      {items.map((a) => {
        const href = a.action !== "delete" ? activityHref(a) : null;
        const color = a.action === "delete" ? "text-v-err" : a.action === "create" ? "text-v-ok" : a.action === "transition" ? "text-v-warn" : "text-v-accent";
        const body = (
          <>
            <span className={`inline-block w-3 text-center ${color}`}>{ACTION_ICON[a.action] ?? "•"}</span>{" "}
            <span className="text-v-num">{a.id.toString(16).padStart(7, "0")}</span>{" "}
            <span style={{ color: a.avatar_color ?? undefined }}>{a.author ?? "system"}</span>{" "}
            <span className="text-v-fg">{a.summary}</span>{" "}
            <span className="text-v-cmt">({fmt.rel(a.created_at)})</span>
          </>
        );
        return (
          <div key={a.id} className="v-logrow truncate">
            {href ? <Link href={href} className="hover:underline">{body}</Link> : body}
          </div>
        );
      })}
    </div>
  );
}

export function RoleChip({ role }: { role: string }) {
  const color = role === "owner" ? "var(--v-warn)" : role === "admin" ? "var(--v-kw)" : role === "viewer" ? "var(--v-muted)" : "var(--v-ok)";
  return <Chip color={color}>{role}</Chip>;
}
