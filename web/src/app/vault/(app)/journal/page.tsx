"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import clsx from "clsx";
import { kindById } from "@/lib/vault/config";
import { downloadText, qs, useDebounced, useFetch, useTabTitle } from "@/lib/vault/client";
import type { Entry, MemberLite, Strategy } from "@/lib/vault/types";
import { useVault } from "@/components/vault/VaultContext";
import { Avatar, Btn, Chip, Empty, ErrorBox, Input, KindBadge, Loading, PageHeader, Select, Tags } from "@/components/vault/ui";

/** The entry's day and time on this device's clock (records are stored in UTC). */
const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const localTime = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

export default function JournalPage() {
  useTabTitle("journal/");
  const { config, fmt, prefs, setPrefs, canEdit, lang } = useVault();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [strategy, setStrategy] = useState("");
  const [author, setAuthor] = useState("");
  const [tag, setTag] = useState("");
  const dq = useDebounced(q);
  const { data, error, loading } = useFetch<{ items: Entry[] }>(
    `r/entries${qs({ q: dq, kind, strategy_id: strategy, created_by: author, tag, limit: 500, sort: "created_at" })}`
  );
  const strategies = useFetch<{ items: Strategy[] }>("r/strategies?limit=500&sort=name&dir=asc");
  const members = useFetch<{ members: MemberLite[] }>("members");
  const items = useMemo(() => data?.items ?? [], [data]);
  const view = prefs.journalView;

  const byDay = useMemo(() => {
    const m = new Map<string, Entry[]>();
    for (const e of items) {
      const d = localDay(e.created_at);
      m.set(d, [...(m.get(d) ?? []), e]);
    }
    return [...m.entries()];
  }, [items]);

  const exportMd = () => {
    const md = items
      .map((e) => `# ${e.title}\n\n> ${kindById(config, e.kind).label} · ${e.author} · ${e.created_at.slice(0, 10)}${e.strategy_name ? ` · ${e.strategy_name}` : ""}${e.tags.length ? ` · ${e.tags.map((t) => "#" + t).join(" ")}` : ""}\n\n${e.content_md}\n`)
      .join("\n---\n\n");
    downloadText(`journal-${new Date().toISOString().slice(0, 10)}.md`, md, "text/markdown");
  };

  return (
    <>
      <PageHeader
        path={["journal"]}
        title={`journal/ (${items.length})`}
        sub="lab notebook: hypotheses, observations, decisions, bugs, post-mortems"
        actions={
          <>
            <div className="flex rounded-v border border-v-border text-xs">
              {(["list", "cards", "timeline"] as const).map((v) => (
                <button key={v} onClick={() => setPrefs({ journalView: v })} className={clsx("v-tap px-2 py-0.5", view === v ? "bg-v-bg3 text-v-accent" : "text-v-muted")}>{v}</button>
              ))}
            </div>
            <Btn size="sm" onClick={exportMd}>⤓ .md</Btn>
            {canEdit && <Btn variant="primary" href="/vault/journal/new">+ entry</Btn>}
          </>
        }
      />
      <div className="v-scrollrow mb-3 flex flex-wrap gap-1">
        <button onClick={() => setKind("")} className={clsx("v-tap shrink-0 rounded-v border px-2 py-0.5 text-xs", !kind ? "border-v-accent text-v-accent" : "border-v-border text-v-muted")}>all</button>
        {config.entryKinds.map((k) => (
          <button
            key={k.id}
            onClick={() => setKind(kind === k.id ? "" : k.id)}
            className="v-tap shrink-0 whitespace-nowrap rounded-v border px-2 py-0.5 text-xs"
            style={{ borderColor: kind === k.id ? k.color : "var(--v-border)", color: kind === k.id ? k.color : "var(--v-muted)" }}
          >
            {k.icon} {k.label}
          </button>
        ))}
      </div>
      <div className="v-filters mb-4 grid gap-2 sm:grid-cols-4">
        <Input className="sm:col-span-2" placeholder="grep -ri …" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={strategy} onChange={setStrategy} placeholder="strategy: *" options={[{ value: "none", label: "(unlinked)" }, ...(strategies.data?.items ?? []).map((s) => ({ value: String(s.id), label: s.name }))]} />
        <Select value={author} onChange={setAuthor} placeholder="author: *" options={(members.data?.members ?? []).map((m) => ({ value: String(m.id), label: m.display_name || m.username }))} />
      </div>
      {tag && <div className="mb-3 text-xs">tag <Chip>#{tag}</Chip> <button className="text-v-muted hover:text-v-err" onClick={() => setTag("")}>clear ×</button></div>}
      {error && <ErrorBox error={error} />}
      {loading && !data ? (
        <Loading what="cat" />
      ) : items.length === 0 ? (
        <Empty cmd="ls journal/">{canEdit && <Btn variant="primary" href="/vault/journal/new">+ write an entry</Btn>}</Empty>
      ) : view === "cards" ? (
        <div className="grid gap-v sm:grid-cols-2 xl:grid-cols-3">
          {items.map((e) => {
            const k = kindById(config, e.kind);
            return (
              <Link key={e.id} href={`/vault/journal/${e.id}`} className="flex flex-col rounded-v border border-v-border bg-v-bg2/60 p-3 hover:border-v-accent" style={{ borderTop: `2px solid ${k.color}` }}>
                <div className="flex items-center gap-2 text-xs">
                  <KindBadge kind={e.kind} />
                  {e.pinned && <span className="text-v-warn">★</span>}
                  {e.visibility === "private" && <span title="private">🔒</span>}
                  <span className="ml-auto text-v-cmt">{fmt.rel(e.created_at)}</span>
                </div>
                <div className="mt-2 font-semibold text-v-fg">{e.title}</div>
                <div className="mt-1 line-clamp-4 flex-1 whitespace-pre-line text-xs text-v-muted">{e.content_md.replace(/[#*`>|]/g, "").slice(0, 400)}</div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                  <Avatar name={e.author} color={e.author_color} size={16} />
                  <span>{e.author}</span>
                  {e.strategy_name && <span className="text-v-fn">λ {e.strategy_name}</span>}
                  {e.comment_count > 0 && <span className="text-v-muted">✎ {e.comment_count}</span>}
                </div>
                <div className="mt-1"><Tags tags={e.tags} onClick={setTag} /></div>
              </Link>
            );
          })}
        </div>
      ) : view === "timeline" ? (
        <div className="space-y-5">
          {byDay.map(([day, list]) => (
            <div key={day} className="v-day grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3">
              <div className="pt-1 text-right text-xs text-v-num">{fmt.date(day)}</div>
              <div className="space-y-2 border-l border-v-border pl-4">
                {list.map((e) => {
                  const k = kindById(config, e.kind);
                  return (
                    <Link key={e.id} href={`/vault/journal/${e.id}`} className="relative block text-xs hover:text-v-accent">
                      <span className="absolute -left-[1.4rem] top-0.5 h-2.5 w-2.5 rounded-full" style={{ background: k.color }} />
                      <span className="text-v-cmt">{localTime(e.created_at)}</span> {k.icon} <span className="font-semibold">{e.title}</span>
                      <span className="text-v-muted"> — {e.author}{e.strategy_name ? ` · λ ${e.strategy_name}` : ""}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-v border border-v-border">
          {items.map((e) => (
            <div
              key={e.id}
              tabIndex={0}
              data-nav-row
              onClick={() => router.push(`/vault/journal/${e.id}`)}
              onKeyDown={(ev) => ev.key === "Enter" && router.push(`/vault/journal/${e.id}`)}
              className="flex cursor-pointer flex-wrap items-center gap-2 border-b border-v-border/60 px-3 py-row text-xs last:border-0 hover:bg-v-bg3 focus:bg-v-sel focus:outline-none"
            >
              <span className="w-20 shrink-0 text-v-cmt">{fmt.date(e.created_at)}</span>
              <KindBadge kind={e.kind} />
              {e.pinned && <span className="text-v-warn">★</span>}
              {e.visibility === "private" && <span title="private">🔒</span>}
              <span className="v-rowtitle min-w-0 flex-1 truncate font-semibold text-v-fg">{e.title}</span>
              {e.strategy_name && <span className="text-v-fn">λ {e.strategy_name}</span>}
              <Tags tags={e.tags} onClick={setTag} />
              {e.comment_count > 0 && <span className="text-v-muted">✎{e.comment_count}</span>}
              <span className="flex items-center gap-1 text-v-muted"><Avatar name={e.author} color={e.author_color} size={14} /> {e.author}</span>
            </div>
          ))}
        </div>
      )}
      <div className="mt-3 text-[11px] text-v-cmt">{lang.comment} tip: link records inside any markdown with [[strategy:slug]], [[exp:12]], [[entry:7]], [[data:3]]</div>
    </>
  );
}
