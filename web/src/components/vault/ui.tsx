"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import clsx from "clsx";
import { kindById, stageById, tagColor, verdictById } from "@/lib/vault/config";
import { plainLabel } from "@/lib/vault/plain";
import { useVault } from "./VaultContext";

/** Pick wording: plain English (default) or the code-flavoured original. */
export function useSay() {
  const { prefs } = useVault();
  return (code: string, plain: string) => (prefs.plainMode ? plain : code);
}

/* ---------- syntax tokens ---------- */
export const K = ({ children }: { children: React.ReactNode }) => <span className="text-v-kw">{children}</span>;
export const S = ({ children }: { children: React.ReactNode }) => <span className="text-v-str">{children}</span>;
export const N = ({ children }: { children: React.ReactNode }) => <span className="text-v-num">{children}</span>;
export const F = ({ children }: { children: React.ReactNode }) => <span className="text-v-fn">{children}</span>;
export const T = ({ children }: { children: React.ReactNode }) => <span className="text-v-type">{children}</span>;
export const C = ({ children }: { children: React.ReactNode }) => <span className="text-v-cmt italic">{children}</span>;
export const P = ({ children }: { children: React.ReactNode }) => <span className="text-v-muted">{children}</span>;

/** Comment in the current language: `# text` / `// text` / `-- text`. */
export function Cmt({ children }: { children: React.ReactNode }) {
  const { lang } = useVault();
  return (
    <C>
      {lang.comment} {children}
    </C>
  );
}

/* ---------- code view with a line-number gutter ---------- */
export function CodeLines({ lines, start = 1, className }: { lines: React.ReactNode[]; start?: number; className?: string }) {
  const { prefs } = useVault();
  return (
    <div className={clsx("v-code overflow-x-auto", className)}>
      <table className="border-collapse">
        <tbody>
          {lines.map((l, i) => (
            <tr key={i} className="align-top">
              {prefs.showLineNumbers && (
                <td className="select-none pr-4 text-right text-v-cmt opacity-60 tabular-nums" style={{ minWidth: "2.5em" }}>
                  {start + i}
                </td>
              )}
              <td className="whitespace-pre-wrap break-words">{l === "" ? " " : l}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- layout ---------- */
export function PageHeader({
  path,
  title,
  sub,
  actions,
}: {
  path: string[];
  title?: React.ReactNode;
  sub?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const { prefs } = useVault();
  if (prefs.layout === "session")
    return (
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="vs-kick">
            <b>VAULT</b>
            {path.join(" / ")}
          </div>
          {title && <h1 className="mt-2 text-[28px] font-bold leading-tight tracking-[-0.02em] text-v-fg break-words sm:text-[34px]">{title}</h1>}
          {sub && <div className="mt-1 text-sm text-v-muted">{sub}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    );
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <div className="text-xs text-v-muted">
          <span className="text-v-ok">➜</span> <span className="text-v-type">~/vault</span>
          {path.map((p, i) => (
            <span key={i}>
              <span className="text-v-muted">/</span>
              <span className={i === path.length - 1 ? "text-v-fg" : "text-v-type"}>{p}</span>
            </span>
          ))}
          <span className="text-v-kw"> $</span> <span className="v-caret" />
        </div>
        {title && <h1 className="mt-1 text-xl font-semibold text-v-fn break-words">{title}</h1>}
        {sub && <div className="mt-1 text-xs text-v-muted">{sub}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({
  title,
  file,
  actions,
  children,
  className,
  bodyClass,
}: {
  title?: React.ReactNode;
  file?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClass?: string;
}) {
  return (
    <section className={clsx("v-panel rounded-v border border-v-border bg-v-bg2/60 min-w-0", className)}>
      {(title || file || actions) && (
        <header className="flex items-center justify-between gap-2 border-b border-v-border px-3 py-1.5 text-xs">
          <div className="flex min-w-0 items-center gap-2 truncate">
            {file && <span className="text-v-muted truncate">{file}</span>}
            {title && <span className="font-semibold uppercase tracking-wider text-v-muted">{title}</span>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
        </header>
      )}
      <div className={clsx("p-v", bodyClass)}>{children}</div>
    </section>
  );
}

/* ---------- controls ---------- */
type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "ghost" | "danger";
  size?: "sm" | "md";
  href?: string;
};

export function Btn({ variant = "default", size = "md", className, href, children, ...rest }: BtnProps) {
  const cls = clsx(
    "v-btn inline-flex items-center justify-center gap-1.5 rounded-v border transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap",
    size === "sm" ? "v-btn-sm px-2 py-0.5 text-xs" : "px-3 py-1 text-xs",
    variant === "primary" && "border-transparent bg-v-accent text-v-bg font-semibold hover:brightness-110",
    variant === "default" && "border-v-border bg-v-bg3 text-v-fg hover:border-v-accent",
    variant === "ghost" && "border-transparent text-v-muted hover:text-v-fg hover:bg-v-bg3",
    variant === "danger" && "border-v-err/50 text-v-err hover:bg-v-err hover:text-v-bg",
    className
  );
  if (href)
    return (
      <Link href={href} className={cls}>
        {children}
      </Link>
    );
  return (
    <button className={cls} {...rest}>
      {children}
    </button>
  );
}

const inputCls =
  "w-full rounded-v border border-v-border bg-v-bg px-2 py-1 text-v-fg placeholder:text-v-cmt focus:border-v-accent focus:outline-none";

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={clsx(inputCls, props.className)} />;
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={clsx(inputCls, "resize-y", props.className)} />;
}

export function Select({
  value,
  onChange,
  options,
  placeholder,
  className,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  options: (string | { value: string; label: string })[];
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className={clsx(inputCls, "cursor-pointer", className)}
    >
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => {
        const v = typeof o === "string" ? o : o.value;
        const l = typeof o === "string" ? o : o.label;
        return (
          <option key={v} value={v}>
            {l}
          </option>
        );
      })}
    </select>
  );
}

/** Text input with a datalist of suggestions (free text still allowed). */
export function Combo({
  value,
  onChange,
  options,
  placeholder,
  id,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
  id: string;
}) {
  return (
    <>
      <Input list={id} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      <datalist id={id}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </>
  );
}

export function Field({
  label,
  type,
  hint,
  children,
  className,
}: {
  label: string;
  type?: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  const { prefs } = useVault();
  // A <label> passes a tap on its text to the first control inside it, which may be
  // a button (remove a tag, set confidence 1). Focus the box instead.
  const onClick = (e: React.MouseEvent<HTMLLabelElement>) => {
    if ((e.target as HTMLElement).closest("input,select,textarea,button,a")) return;
    e.preventDefault();
    if (!window.getSelection()?.toString()) e.currentTarget.querySelector<HTMLElement>("input,select,textarea")?.focus();
  };
  if (prefs.plainMode) {
    const p = plainLabel(label);
    const h = p.hint ?? hint;
    return (
      <label className={clsx("block min-w-0", className)} onClick={onClick}>
        <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
          <span className="font-semibold text-v-fg">{p.label}</span>
          <span className="truncate text-[10px] text-v-cmt opacity-70" aria-hidden>
            {label}
            {type ? `: ${type}` : ""}
          </span>
        </div>
        {children}
        {h && <div className="mt-1 text-[11px] text-v-muted">{h}</div>}
      </label>
    );
  }
  return (
    <label className={clsx("block min-w-0", className)} onClick={onClick}>
      <div className="mb-1 text-xs">
        <span className="text-v-accent">{label}</span>
        {type && (
          <>
            <span className="text-v-muted">: </span>
            <span className="text-v-type">{type}</span>
          </>
        )}
      </div>
      {children}
      {hint && <div className="mt-1 text-[11px] text-v-cmt">{hint}</div>}
    </label>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: React.ReactNode }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} role="switch" aria-checked={checked} className="v-tap inline-flex items-center gap-2 text-xs text-left">
      <span
        className={clsx("relative inline-block h-4 w-7 shrink-0 rounded-full border transition-colors", checked ? "border-v-accent bg-v-accent" : "border-v-border bg-v-bg3")}
      >
        <span
          className={clsx("absolute top-[1px] h-3 w-3 rounded-full transition-all", checked ? "left-[13px] bg-v-bg" : "left-[1px] bg-v-muted")}
        />
      </span>
      {label && <span>{label}</span>}
    </button>
  );
}

export function Chip({ color, children, className, title }: { color?: string; children: React.ReactNode; className?: string; title?: string }) {
  const c = color ?? "var(--v-muted)";
  return (
    <span
      title={title}
      className={clsx("inline-flex items-center gap-1 rounded-v px-1.5 py-[1px] text-[11px] leading-4 whitespace-nowrap", className)}
      style={{ color: c, background: `color-mix(in srgb, ${c} 14%, transparent)`, border: `1px solid color-mix(in srgb, ${c} 35%, transparent)` }}
    >
      {children}
    </span>
  );
}

export function StageBadge({ stage }: { stage: string }) {
  const { config } = useVault();
  const s = stageById(config, stage);
  return <Chip color={s.color}>● {s.label}</Chip>;
}

export function VerdictBadge({ verdict }: { verdict: string }) {
  const { config } = useVault();
  const v = verdictById(config, verdict);
  return <Chip color={v.color}>{v.label}</Chip>;
}

export function KindBadge({ kind }: { kind: string }) {
  const { config } = useVault();
  const k = kindById(config, kind);
  return (
    <Chip color={k.color}>
      {k.icon} {k.label}
    </Chip>
  );
}

export function Tags({ tags, onClick }: { tags: string[]; onClick?: (t: string) => void }) {
  const { config } = useVault();
  if (!tags?.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {tags.map((t) => (
        <span key={t} onClick={onClick ? (e) => { e.preventDefault(); e.stopPropagation(); onClick(t); } : undefined} className={onClick ? "cursor-pointer" : undefined}>
          <Chip color={tagColor(config, t) ?? "var(--v-type)"}>#{t}</Chip>
        </span>
      ))}
    </span>
  );
}

export function TagInput({ value, onChange, suggestions = [], placeholder }: { value: string[]; onChange: (v: string[]) => void; suggestions?: string[]; placeholder?: string }) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const parts = raw.split(",").map((s) => s.trim().replace(/^#/, "")).filter(Boolean);
    if (!parts.length) return;
    onChange([...new Set([...value, ...parts])]);
    setDraft("");
  };
  const listId = `tags-${useId()}`;
  return (
    <div className="flex flex-wrap items-center gap-1 rounded-v border border-v-border bg-v-bg px-1.5 py-1 focus-within:border-v-accent">
      {value.map((t) => (
        <span key={t} className="inline-flex items-center gap-1 rounded-v bg-v-bg3 px-1.5 text-xs text-v-type">
          {t}
          <button type="button" className="v-hit px-1 text-v-muted hover:text-v-err" aria-label={`Remove ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}>
            ×
          </button>
        </span>
      ))}
      <input
        list={listId}
        value={draft}
        placeholder={value.length ? "" : placeholder ?? "add, comma separated"}
        onChange={(e) => {
          const v = e.target.value;
          if (v.endsWith(",")) add(v);
          else setDraft(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add(draft);
          } else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={() => draft && add(draft)}
        className="min-w-[8ch] flex-1 bg-transparent px-1 text-v-fg outline-none placeholder:text-v-cmt"
      />
      <datalist id={listId}>
        {suggestions.filter((s) => !value.includes(s)).map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  );
}

export function Avatar({ name, color, size = 22 }: { name?: string | null; color?: string | null; size?: number }) {
  const initials = (name ?? "?").split(/[\s_.-]+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-v font-bold"
      style={{ width: size, height: size, fontSize: size * 0.42, background: color ?? "var(--v-accent)", color: "var(--v-bg)" }}
      title={name ?? ""}
    >
      {initials}
    </span>
  );
}

export function Loading({ what = "loading" }: { what?: string }) {
  return (
    <div className="py-6 text-xs text-v-muted">
      <span className="text-v-kw">await</span> <span className="text-v-fn">{what}</span>()<span className="text-v-muted">…</span> <span className="v-caret" />
    </div>
  );
}

export function ErrorBox({ error }: { error: string }) {
  return (
    <div className="rounded-v border border-v-err/50 bg-v-err/10 px-3 py-2 text-xs text-v-err">
      <span className="font-semibold">Traceback (most recent call last):</span>
      <div className="mt-1">  Error: {error}</div>
    </div>
  );
}

export function Empty({ cmd, children }: { cmd: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-v border border-dashed border-v-border px-4 py-8 text-center text-xs text-v-muted">
      <div>
        <span className="text-v-ok">$</span> {cmd}
      </div>
      <div className="mt-1 text-v-cmt">{"// "}0 results</div>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="v-overlay fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-black/50 p-4 pt-[10vh]" onMouseDown={onClose}>
      <div
        className={clsx("w-full rounded-v border border-v-border bg-v-bg2 shadow-2xl", wide ? "max-w-3xl" : "max-w-lg")}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-v-border px-3 py-1.5 text-xs">
          <span className="text-v-muted">{title}</span>
          <button className="v-tap text-v-muted hover:text-v-err" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export function TabBar<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: React.ReactNode }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="v-scrollrow flex flex-wrap border-b border-v-border text-xs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={(e) => {
            onChange(t.id);
            e.currentTarget.scrollIntoView({ block: "nearest", inline: "center" });
          }}
          className={clsx(
            "v-tap shrink-0 whitespace-nowrap -mb-px border-b-2 px-3 py-1.5 transition-colors",
            value === t.id ? "border-v-accent text-v-fg" : "border-transparent text-v-muted hover:text-v-fg"
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "ok" | "err" | "warn" | "accent" }) {
  return (
    <div className="rounded-v border border-v-border bg-v-bg2/60 px-3 py-2 min-w-0">
      <div className="text-[11px] text-v-muted truncate">{label}</div>
      <div
        className={clsx(
          "mt-0.5 text-lg font-semibold tabular-nums truncate",
          tone === "ok" && "text-v-ok",
          tone === "err" && "text-v-err",
          tone === "warn" && "text-v-warn",
          tone === "accent" && "text-v-accent",
          !tone && "text-v-num"
        )}
      >
        {value}
      </div>
    </div>
  );
}

/** <kbd> styled key hint */
export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded-v border border-v-border bg-v-bg3 px-1 text-[10px] text-v-muted">{children}</kbd>;
}
