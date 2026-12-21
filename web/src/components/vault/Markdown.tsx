"use client";

import Link from "next/link";
import ReactMarkdown, { type Options } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";

// Wiki-style cross references: [[strategy:slug]] [[exp:12]] [[entry:7]] [[data:3]] [[math:sharpe]]
const ROUTES: Record<string, string> = {
  strategy: "/vault/strategies/",
  s: "/vault/strategies/",
  exp: "/vault/experiments/",
  experiment: "/vault/experiments/",
  entry: "/vault/journal/",
  note: "/vault/journal/",
  data: "/vault/datasets/",
  dataset: "/vault/datasets/",
  math: "/vault/methodology/",
  method: "/vault/methodology/",
};

// Code blocks and `code` come first in the pattern, so a [[ref]] inside them stays as typed.
const REF = /(^|\n)(```|~~~)[\s\S]*?(?:\n\2|$)|(`+)(?!`)(?:(?!\n\s*\n)[\s\S])*?[^`]\3(?!`)|\[\[([a-z]+):([\w.-]+)(?:\|([^\]]+))?\]\]/gi;

export function expandRefs(md: string): string {
  return md.replace(REF, (m, _nl, _fence, _tick, kind?: string, id?: string, label?: string) => {
    const base = kind && ROUTES[kind.toLowerCase()];
    if (!base) return m;
    return `[${label ?? `${kind}:${id}`}](${base}${id})`;
  });
}

export type MarkdownProps = {
  children: string;
  className?: string;
  /** Extra plugins (MathMarkdown adds formulas without loading KaTeX on every page). */
  remark?: Options["remarkPlugins"];
  rehype?: Options["rehypePlugins"];
};

export default function Markdown({ children, className, remark, rehype }: MarkdownProps) {
  if (!children?.trim()) return <div className="text-xs text-v-cmt italic">{"/* empty */"}</div>;
  return (
    <div className={`v-md ${className ?? ""}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, ...(remark ?? [])]}
        rehypePlugins={[...(rehype ?? []), [rehypeHighlight, { detect: true, ignoreMissing: true }]]}
        components={{
          a: ({ href, children }) =>
            href?.startsWith("/") ? (
              <Link href={href}>{children}</Link>
            ) : (
              <a href={href} target="_blank" rel="noreferrer noopener">
                {children}
              </a>
            ),
        }}
      >
        {expandRefs(children)}
      </ReactMarkdown>
    </div>
  );
}
