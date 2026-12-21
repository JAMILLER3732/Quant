"use client";

import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { texifyMarkdown } from "@/lib/vault/texify";
import Markdown, { type MarkdownProps } from "./Markdown";

// Only $$…$$ is a formula. A single $ stays a dollar sign, since trading notes are full of them.
const REMARK: MarkdownProps["remark"] = [[remarkMath, { singleDollarTextMath: false }]];
const REHYPE: MarkdownProps["rehype"] = [rehypeKatex];

export default function MathMarkdown({ children, className }: { children: string; className?: string }) {
  return (
    <Markdown className={className} remark={REMARK} rehype={REHYPE}>
      {texifyMarkdown(children ?? "")}
    </Markdown>
  );
}
