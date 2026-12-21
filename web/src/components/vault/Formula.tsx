"use client";

import { useMemo } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { toTex } from "@/lib/vault/texify";

/** A formula, drawn. Takes LaTeX or plain typing (`latex` skips the plain reading); shows the text as written while it can't be read. */
export default function Formula({ src, inline = false, latex = false, className }: { src: string; inline?: boolean; latex?: boolean; className?: string }) {
  const html = useMemo(() => {
    const { tex, ok } = latex ? { tex: src, ok: true } : toTex(src);
    if (!ok || !tex) return null;
    try {
      // KaTeX escapes its input; `trust` stays off, so no links or raw HTML get through.
      return katex.renderToString(tex, { displayMode: !inline, throwOnError: true, strict: "ignore" });
    } catch {
      return null;
    }
  }, [src, inline, latex]);
  const Tag = inline ? "span" : "div";
  if (html === null) return <Tag className={`font-mono text-v-muted ${inline ? "" : "whitespace-pre-wrap break-words"} ${className ?? ""}`}>{src}</Tag>;
  return <Tag className={`${inline ? "" : "vm-formula"} ${className ?? ""}`} dangerouslySetInnerHTML={{ __html: html }} />;
}
