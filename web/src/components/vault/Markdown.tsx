"use client";

import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";

// Wiki-style cross references: [[strategy:slug]] [[exp:12]] [[entry:7]] [[data:3]]
const ROUTES: Record<string, string> = {
  strategy: "/vault/strategies/",
  s: "/vault/strategies/",
  exp: "/vault/experiments/",
  experiment: "/vault/experiments/",
  entry: "/vault/journal/",
  note: "/vault/journal/",
  data: "/vault/datasets/",
  dataset: "/vault/datasets/",
};

export function expandRefs(md: string): string {
  return md.replace(/\[\[([a-z]+):([\w.-]+)(?:\|([^\]]+))?\]\]/gi, (m, kind: string, id: string, label?: string) => {
    const base = ROUTES[kind.toLowerCase()];
    if (!base) return m;
    return `[${label ?? `${kind}:${id}`}](${base}${id})`;
  });
}

export default function Markdown({ children, className }: { children: string; className?: string }) {
  if (!children?.trim()) return <div className="text-xs text-v-cmt italic">{"/* empty */"}</div>;
  return (
    <div className={`v-md ${className ?? ""}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }]]}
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
