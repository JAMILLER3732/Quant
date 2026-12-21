"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import clsx from "clsx";
import { useDebounced, useFetch, useTabTitle } from "@/lib/vault/client";
import { matchRef, REFERENCE, sectionById, SECTIONS, TOPICS, type SectionId } from "@/lib/vault/library";
import type { LibraryItem } from "@/lib/vault/types";
import Formula from "@/components/vault/Formula";
import { useVault } from "@/components/vault/VaultContext";
import { Avatar, Btn, Chip, ErrorBox, Input, Loading, PageHeader, Tags } from "@/components/vault/ui";

/** First words of a page for its card: links become their label, formatting marks go, dollar amounts stay. */
function plainText(md: string) {
  return md.replace(/\[\[[a-z]+:([\w.-]+)(?:\|([^\]]+))?\]\]/gi, (_, id: string, label?: string) => label ?? id).replace(/\$\$|[#*`>|]/g, "").slice(0, 200);
}

function Library() {
  useTabTitle("methodology/");
  const { canEdit, fmt } = useVault();
  const router = useRouter();
  const sp = useSearchParams();
  const section: SectionId = sectionById(sp.get("tab") ?? "methodology").id;
  const [q, setQ] = useState("");
  const [topic, setTopic] = useState("");
  const dq = useDebounced(q.trim());
  const { data, error, loading } = useFetch<{ items: LibraryItem[] }>(`r/library?limit=1000${dq ? `&q=${encodeURIComponent(dq)}` : ""}`);

  const own = useMemo(() => data?.items ?? [], [data]);
  const refs = useMemo(() => REFERENCE.filter((c) => !dq || matchRef(c, dq)), [dq]);
  const count = (s: SectionId) => own.filter((x) => x.section === s).length + refs.filter((c) => c.section === s).length;

  const mine = own.filter((x) => x.section === section);
  const cards = refs.filter((c) => c.section === section);
  const topics = [...new Set([...mine.map((x) => x.topic), ...cards.map((c) => c.topic)].filter(Boolean))].sort((a, b) => {
    const ia = TOPICS.indexOf(a), ib = TOPICS.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  });
  const pick = topics.includes(topic) ? topic : "";
  const shownMine = mine.filter((x) => !pick || x.topic === pick);
  const shownCards = cards.filter((c) => !pick || c.topic === pick);
  const def = sectionById(section);

  return (
    <>
      <PageHeader
        path={["methodology"]}
        title="Methodology, notes & math"
        sub="How we test ideas, what we've learned, and the formulas behind the numbers"
        actions={canEdit && <Btn variant="primary" href={`/vault/methodology/new?section=${section}`}>+ new {def.one}</Btn>}
      />
      <div className="vm-tabs" role="tablist" aria-label="Sections">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={s.id === section}
            className={clsx("vm-tab", s.id === section && "on")}
            onClick={() => {
              setTopic("");
              router.replace(`/vault/methodology?tab=${s.id}`, { scroll: false });
            }}
          >
            <b><span className="hidden sm:inline">{s.icon} </span>{s.tab} <em className="hidden sm:inline">{data ? count(s.id) : ""}</em></b>
            <span>{s.blurb}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 mb-4 space-y-3">
        <Input type="search" aria-label="Search" placeholder="Search all three tabs, e.g. drawdown" value={q} onChange={(e) => setQ(e.target.value)} />
        {topics.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {["", ...topics].map((t) => (
              <button key={t || "all"} aria-pressed={pick === t} onClick={() => setTopic(t)} className={clsx("vm-topic", pick === t && "on")}>{t || "All topics"}</button>
            ))}
          </div>
        )}
      </div>
      {error && <ErrorBox error={error} />}
      {loading && !data && <Loading what="open" />}

      {shownMine.length > 0 && (
        <section className="mb-6">
          <h2 className="vm-h">Written by the team</h2>
          <div className="grid gap-v sm:grid-cols-2 xl:grid-cols-3">
            {shownMine.map((x) => (
              <Link key={x.id} href={`/vault/methodology/${x.id}`} className="vm-card">
                <span className="vm-kick">{x.topic || def.one}{x.pinned && <span className="text-v-warn"> ★</span>}{x.visibility === "private" && <span title="only you can see this"> 🔒</span>}</span>
                <b>{x.title}</b>
                {x.formula && <Formula src={x.formula} className="vm-mini" />}
                <span className="line-clamp-3 text-v-muted">{x.summary || plainText(x.content_md)}</span>
                <Tags tags={x.tags} />
                <span className="mt-auto flex items-center gap-2 pt-1 text-xs text-v-cmt">
                  <Avatar name={x.author} color={x.author_color} size={16} /> {x.author} · {fmt.rel(x.updated_at)}
                  {x.comment_count > 0 && <span>· ✎ {x.comment_count}</span>}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {shownCards.length > 0 && (
        <section>
          <h2 className="vm-h">Built-in reference</h2>
          <div className="grid gap-v sm:grid-cols-2 xl:grid-cols-3">
            {shownCards.map((c) => (
              <Link key={c.slug} href={`/vault/methodology/${c.slug}`} className="vm-card">
                <span className="vm-kick">{c.topic}</span>
                <b>{c.title}</b>
                {c.tex && <Formula latex src={c.tex} className="vm-mini" />}
                <span className="text-v-muted">{c.summary}</span>
                {c.where && <span className="mt-auto pt-1"><Chip color="var(--v-type)">{c.where.label.split(":")[0]}</Chip></span>}
              </Link>
            ))}
          </div>
        </section>
      )}

      {data && !shownMine.length && !shownCards.length && (
        <div className="vm-empty">
          {dq ? (
            <p>Nothing in {def.tab} matches “{dq}”.</p>
          ) : (
            <>
              <b>No notes yet</b>
              <p>Write down what you read, what you noticed, or a rule you want to remember. Notes can include formulas.</p>
              {canEdit && <Btn variant="primary" href={`/vault/methodology/new?section=${section}`}>+ write the first one</Btn>}
            </>
          )}
        </div>
      )}
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Library />
    </Suspense>
  );
}
