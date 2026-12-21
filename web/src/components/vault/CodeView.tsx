"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { docBlock, plainToCode, type CodeLine } from "@/lib/vault/translate";
import Markdown from "./Markdown";
import { useVault } from "./VaultContext";

const KEYWORDS = new Set(["if", "and", "or", "not", "end", "then", "WHEN", "THEN", "AND", "OR", "NOT", "true", "false", "True", "False"]);

// Colour one line of generated code.
function Highlight({ line }: { line: CodeLine }) {
  if (line.kind === "comment") return <span className="italic text-v-cmt">{line.text}</span>;
  const parts = line.text.split(/("[^"]*"|'[^']*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][\w]*\b(?=\()|\b[A-Za-z_][\w]*\b)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (!p) return null;
        if (/^["']/.test(p)) return <span key={i} className="text-v-str">{p}</span>;
        if (/^\d/.test(p)) return <span key={i} className="text-v-num">{p}</span>;
        if (KEYWORDS.has(p)) return <span key={i} className="text-v-kw">{p}</span>;
        if (/^[A-Za-z_]/.test(p) && parts[i + 1]?.startsWith("(")) return <span key={i} className="text-v-fn">{p}</span>;
        if (/^[A-Za-z_]/.test(p)) return <span key={i} className="text-v-fg">{p}</span>;
        return <span key={i} className="text-v-muted">{p}</span>;
      })}
    </>
  );
}

export function CodeLines({ lines, className }: { lines: CodeLine[]; className?: string }) {
  const { prefs } = useVault();
  return (
    <div className={clsx("font-mono text-xs leading-relaxed", className)}>
      {lines.map((l, i) => (
        <div key={i} className="flex">
          {prefs.showLineNumbers && <span className="w-8 shrink-0 select-none pr-3 text-right text-v-cmt opacity-60">{i + 1}</span>}
          <span className="min-w-0 whitespace-pre-wrap break-words">{l.kind === "blank" ? " " : <Highlight line={l} />}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Shows text the member typed in plain English, converted to code in their
 * language mode, with a switch to see it exactly as written.
 * kind="rules" converts sentences to statements; kind="doc" wraps prose as a
 * doc comment.
 */
export function PlainAsCode({
  text,
  kind = "rules",
  empty,
  initial,
}: {
  text: string;
  kind?: "rules" | "doc";
  empty?: string;
  /** Fixed starting view that is not saved to settings (e.g. long journal notes). */
  initial?: "code" | "text";
}) {
  const { prefs, setPrefs, lang } = useVault();
  const [local, setLocal] = useState<"code" | "text" | null>(initial ?? null);
  const view = local ?? prefs.rulesView;
  const lines = useMemo(() => (kind === "doc" ? docBlock(text, lang.id) : plainToCode(text, lang.id, prefs.naming)), [text, kind, lang.id, prefs.naming]);
  if (!text?.trim()) return <span className="text-xs italic text-v-cmt">{lang.comment} {empty ?? "nothing written yet"}</span>;
  return (
    <div>
      <div className="mb-1 flex justify-end gap-1 text-[10px]">
        {(["code", "text"] as const).map((v) => (
          <button
            key={v}
            type="button"
            className={clsx("v-tap rounded px-1.5 py-0.5", view === v ? "bg-v-sel text-v-fg" : "text-v-muted hover:text-v-accent")}
            onClick={() => {
              setLocal(v);
              if (!initial) setPrefs({ rulesView: v });
            }}
          >
            {v === "code" ? "</> as code" : "¶ as written"}
          </button>
        ))}
      </div>
      {view === "code" ? <CodeLines lines={lines} /> : <Markdown>{text}</Markdown>}
    </div>
  );
}

/** Live "what this looks like as code" strip under a text box. */
export function LivePreview({ text, kind = "rules" }: { text: string; kind?: "rules" | "doc" }) {
  const { prefs, lang } = useVault();
  const lines = useMemo(() => (kind === "doc" ? docBlock(text, lang.id) : plainToCode(text, lang.id, prefs.naming)), [text, kind, lang.id, prefs.naming]);
  if (!text?.trim()) return null;
  return (
    <div className="mt-1 rounded border border-dashed border-v-border bg-v-bg/60 p-2">
      <div className="mb-1 text-[10px] uppercase tracking-wider text-v-muted">→ as code ({lang.label})</div>
      <CodeLines lines={lines} />
    </div>
  );
}
