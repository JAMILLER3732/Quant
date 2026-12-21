"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import Markdown from "./Markdown";
import { useIsPhone } from "@/lib/vault/client";
import { useVault } from "./VaultContext";
import { Kbd } from "./ui";

type Mode = "write" | "split" | "preview";

const TOOLS: { id: string; label: string; title: string }[] = [
  { id: "bold", label: "B", title: "bold" },
  { id: "italic", label: "I", title: "italic" },
  { id: "code", label: "</>", title: "inline code" },
  { id: "h2", label: "H2", title: "heading" },
  { id: "ul", label: "•", title: "bullet list" },
  { id: "task", label: "☐", title: "task" },
  { id: "block", label: "{ }", title: "code block" },
  { id: "table", label: "⊞", title: "table" },
  { id: "link", label: "↗", title: "link" },
  { id: "ref", label: "[[ ]]", title: "cross-reference: [[strategy:slug]] [[exp:12]] [[entry:7]] [[data:3]]" },
  { id: "time", label: "⏱\uFE0E", title: "timestamp" },
  { id: "math", label: "∑", title: "formula: type it between the $$ signs, e.g. $$average win / average loss$$" },
];

export default function MarkdownEditor({
  value,
  onChange,
  onSave,
  draftKey,
  minHeight: fullHeight = 320,
  filename = "notes.md",
  templates,
  math = false,
  Preview = Markdown,
}: {
  value: string;
  onChange: (v: string) => void;
  onSave?: () => void;
  draftKey?: string;
  minHeight?: number;
  filename?: string;
  templates?: { label: string; body: string }[];
  /** Offer the formula button; pass a Preview that renders $$…$$. */
  math?: boolean;
  Preview?: React.ComponentType<{ children: string }>;
}) {
  const { prefs, lang } = useVault();
  // Side by side needs width: on a phone it opens on "write", with "preview" one tap away.
  const phone = useIsPhone();
  const [picked, setMode] = useState<Mode | null>(null);
  const wanted = picked ?? prefs.editorMode;
  const mode: Mode = phone && wanted === "split" ? "write" : wanted;
  const minHeight = phone ? Math.min(fullHeight, 260) : fullHeight;
  const ta = useRef<HTMLTextAreaElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [initial] = useState(value);
  const [saved, setSaved] = useState<string | null>(null);
  const wrote = useRef(false);

  // Autosave drafts to localStorage; offer to restore on mount. The offered draft is
  // held in state, and nothing is written until the text changes, so opening the
  // editor can't overwrite the very draft it offers.
  useEffect(() => {
    if (!draftKey || !prefs.autosaveDrafts) return;
    const s = localStorage.getItem(`vault-draft:${draftKey}`);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
    if (s && s !== value && s.trim()) setSaved(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);
  useEffect(() => {
    if (!draftKey || !prefs.autosaveDrafts) return;
    if (value === initial && !wrote.current) return;
    const t = setTimeout(() => {
      wrote.current = true;
      try {
        localStorage.setItem(`vault-draft:${draftKey}`, value);
      } catch {
        /* storage full or blocked: the text is still in the editor */
      }
    }, 400);
    return () => clearTimeout(t);
  }, [value, initial, draftKey, prefs.autosaveDrafts]);

  const lines = value.split("\n").length;
  const words = value.trim() ? value.trim().split(/\s+/).length : 0;

  function edit(fn: (sel: string, before: string, after: string) => { text: string; selStart: number; selEnd: number }) {
    const el = ta.current;
    if (!el) return;
    const s = el.selectionStart, e = el.selectionEnd;
    const r = fn(value.slice(s, e), value.slice(0, s), value.slice(e));
    onChange(r.text);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(r.selStart, r.selEnd);
    });
  }
  const wrap = (l: string, r = l, placeholder = "text") =>
    edit((sel, b, a) => {
      const inner = sel || placeholder;
      return { text: b + l + inner + r + a, selStart: b.length + l.length, selEnd: b.length + l.length + inner.length };
    });
  const insertLine = (snippet: string) =>
    edit((sel, b, a) => {
      const nl = b && !b.endsWith("\n") ? "\n" : "";
      const ins = nl + snippet;
      return { text: b + ins + a, selStart: b.length + ins.length, selEnd: b.length + ins.length };
    });

  const codeLang = { python: "python", typescript: "ts", rust: "rust", cpp: "cpp", go: "go", julia: "julia", pine: "pine", sql: "sql", csharp: "csharp", r: "r" }[lang.id] ?? "";
  const runTool = (id: string) => {
    switch (id) {
      case "bold": return wrap("**");
      case "italic": return wrap("_");
      case "code": return wrap("`", "`", "code");
      case "h2": return insertLine("## ");
      case "ul": return insertLine("- ");
      case "task": return insertLine("- [ ] ");
      case "block": return wrap("```" + codeLang + "\n", "\n```\n", "# code");
      case "table": return insertLine("| metric | value |\n|---|---|\n|  |  |\n");
      case "link": return wrap("[", "](https://)", "label");
      case "ref": return wrap("[[", "]]", "exp:1");
      case "math": return wrap("$$", "$$", "average win / average loss");
      case "time": return insertLine(`**${new Date().toISOString().slice(0, 16).replace("T", " ")}** — `);
    }
  };

  return (
    <div className="rounded-v border border-v-border bg-v-bg min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-v-border bg-v-bg2 px-2 py-1 text-xs">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="truncate text-v-muted">{filename}</span>
          {saved !== null && (
            <button
              type="button"
              className="v-tap text-v-warn underline"
              onClick={() => {
                onChange(saved);
                setSaved(null);
              }}
            >
              restore unsaved draft?
            </button>
          )}
        </div>
        <div className="v-scrollrow flex max-w-full flex-wrap items-center gap-0.5">
          {mode !== "preview" &&
            TOOLS.filter((t) => math || t.id !== "math").map((t) => (
              <button key={t.id} type="button" title={t.title} aria-label={t.title} onClick={() => runTool(t.id)} className="v-tap shrink-0 rounded-v px-1.5 py-0.5 text-v-muted hover:bg-v-bg3 hover:text-v-fg">
                {t.label}
              </button>
            ))}
          {templates && templates.length > 0 && mode !== "preview" && (
            <select
              className="ml-1 shrink-0 rounded-v border border-v-border bg-v-bg px-1 py-0.5 text-v-muted"
              value=""
              onChange={(e) => {
                const t = templates.find((x) => x.label === e.target.value);
                if (t) insertLine(t.body);
              }}
            >
              <option value="">+ template</option>
              {templates.map((t) => (
                <option key={t.label}>{t.label}</option>
              ))}
            </select>
          )}
          <span className="mx-1 h-4 w-px shrink-0 bg-v-border" />
          {(["write", "split", "preview"] as Mode[]).filter((m) => !phone || m !== "split").map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={clsx("v-tap shrink-0 rounded-v px-1.5 py-0.5", mode === m ? "bg-v-bg3 text-v-accent" : "text-v-muted hover:text-v-fg")}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className={clsx("grid", mode === "split" ? "md:grid-cols-2" : "grid-cols-1")}>
        {mode !== "preview" && (
          <div className="relative flex min-w-0" style={{ minHeight }}>
            {prefs.showLineNumbers && !prefs.editorWrap && (
              <div ref={gutter} className="select-none overflow-hidden border-r border-v-border bg-v-bg2/50 px-2 py-2 text-right text-v-cmt tabular-nums" style={{ minWidth: "3em" }}>
                {Array.from({ length: lines }, (_, i) => (
                  <div key={i} className={cursor.line === i + 1 ? "text-v-fg" : undefined}>
                    {i + 1}
                  </div>
                ))}
              </div>
            )}
            <textarea
              ref={ta}
              value={value}
              spellCheck={false}
              wrap={prefs.editorWrap ? "soft" : "off"}
              onScroll={(e) => {
                if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
              }}
              onChange={(e) => onChange(e.target.value)}
              onSelect={(e) => {
                const el = e.currentTarget;
                const before = el.value.slice(0, el.selectionStart).split("\n");
                setCursor({ line: before.length, col: before[before.length - 1].length + 1 });
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "s") {
                  e.preventDefault();
                  onSave?.();
                } else if ((e.metaKey || e.ctrlKey) && e.key === "b") {
                  e.preventDefault();
                  wrap("**");
                } else if (e.key === "Tab") {
                  e.preventDefault();
                  edit((sel, b, a) => ({ text: b + "  " + sel + a, selStart: b.length + 2, selEnd: b.length + 2 }));
                } else if (e.key === "Enter") {
                  // continue lists / checklists
                  const el = e.currentTarget;
                  const lineStart = value.lastIndexOf("\n", el.selectionStart - 1) + 1;
                  const line = value.slice(lineStart, el.selectionStart);
                  const m = line.match(/^(\s*)([-*] \[[ x]\] |[-*] |\d+\. )/);
                  if (m) {
                    e.preventDefault();
                    if (line.trim() === m[2].trim()) {
                      edit((_s, b, a) => ({ text: b.slice(0, lineStart) + a, selStart: lineStart, selEnd: lineStart }));
                    } else {
                      const next = m[2].replace(/\[x\]/, "[ ]").replace(/^(\d+)\./, (_, n) => `${Number(n) + 1}.`);
                      edit((sel, b, a) => ({ text: b + "\n" + m[1] + next + a, selStart: b.length + 1 + m[1].length + next.length, selEnd: b.length + 1 + m[1].length + next.length }));
                    }
                  }
                }
              }}
              className="w-full flex-1 resize-y bg-transparent px-3 py-2 text-v-fg outline-none placeholder:text-v-cmt"
              style={{ minHeight, tabSize: 2 }}
              placeholder={`${lang.comment} start typing markdown…  (${"⌘/Ctrl+S"} to save)`}
            />
          </div>
        )}
        {mode !== "write" && (
          <div className={clsx("min-w-0 overflow-auto px-4 py-3", mode === "split" && "border-t border-v-border md:border-l md:border-t-0")} style={{ maxHeight: mode === "split" ? 640 : undefined }}>
            <Preview>{value}</Preview>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between border-t border-v-border bg-v-bg2 px-2 py-0.5 text-[11px] text-v-muted">
        <span>
          Ln {cursor.line}, Col {cursor.col} · {lines} lines · {words} words
        </span>
        <span className="hidden sm:inline">
          Markdown · GFM · <Kbd>⌘S</Kbd> save · <Kbd>⌘B</Kbd> bold · [[exp:12]] links
        </span>
      </div>
    </div>
  );
}
