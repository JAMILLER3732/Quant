"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { api, emitChange, useFetch, useTabTitle } from "@/lib/vault/client";
import { REFERENCE, refBySlug, sectionById, type RefCard } from "@/lib/vault/library";
import type { LibraryItem } from "@/lib/vault/types";
import Formula from "@/components/vault/Formula";
import LibraryForm from "@/components/vault/forms/LibraryForm";
import MathMarkdown from "@/components/vault/MathMarkdown";
import { Comments } from "@/components/vault/parts";
import { useVault } from "@/components/vault/VaultContext";
import { Avatar, Btn, Chip, ErrorBox, Loading, PageHeader, Panel, Tags, useSay } from "@/components/vault/ui";

function Back({ section }: { section: string }) {
  return <Link href={`/vault/methodology?tab=${section}`} className="mb-3 inline-block text-sm text-v-accent hover:underline">← All {sectionById(section).tab.toLowerCase()}</Link>;
}

/** A built-in card. Read-only; "make my own copy" opens the editor with it filled in. */
function Reference({ card }: { card: RefCard }) {
  useTabTitle(card.title);
  const { canEdit, toast } = useVault();
  const near = REFERENCE.filter((c) => c.topic === card.topic && c.slug !== card.slug);
  return (
    <div className="mx-auto max-w-3xl">
      <Back section={card.section} />
      <PageHeader
        path={["methodology", card.topic.toLowerCase()]}
        title={card.title}
        sub={card.summary}
        actions={
          <>
            <Btn size="sm" title="Copy a link you can paste into any note" onClick={() => { navigator.clipboard.writeText(`[[math:${card.slug}|${card.title}]]`); toast("link copied, paste it into any note", "info"); }}>⧉ copy link for notes</Btn>
            {canEdit && <Btn size="sm" href={`/vault/methodology/new?from=${card.slug}`}>✎ make my own copy</Btn>}
          </>
        }
      />
      {card.tex && (
        <Panel>
          <Formula latex src={card.tex} className="vm-big" />
          {card.vars && (
            <dl className="vm-vars">
              {card.vars.map(([s, m]) => (
                <div key={s}><dt><Formula latex src={s} inline /></dt><dd>{m}</dd></div>
              ))}
            </dl>
          )}
        </Panel>
      )}
      <Panel className={card.tex ? "mt-4" : undefined}><MathMarkdown className="vm-text">{card.body}</MathMarkdown></Panel>
      {card.where && (
        <p className="mt-4 text-sm text-v-muted">
          Where the site uses it: {card.where.href ? <Link href={card.where.href} className="text-v-accent hover:underline">{card.where.label} →</Link> : card.where.label}
        </p>
      )}
      {near.length > 0 && (
        <div className="mt-6">
          <h2 className="vm-h">More on {card.topic.toLowerCase()}</h2>
          <div className="flex flex-wrap gap-1.5">
            {near.map((c) => <Link key={c.slug} href={`/vault/methodology/${c.slug}`} className="vm-topic">{c.title}</Link>)}
          </div>
        </div>
      )}
    </div>
  );
}

function Own({ id }: { id: string }) {
  const router = useRouter();
  const { fmt, toast, confirm, canEdit, me, isAdmin } = useVault();
  const say = useSay();
  const { data, error, setData } = useFetch<{ item: LibraryItem }>(`r/library/${id}`);
  const [editing, setEditing] = useState(false);
  const x = data?.item;
  useTabTitle(x ? x.title.slice(0, 24) : null);
  if (error) return <ErrorBox error={error} />;
  if (!x) return <Loading what="open" />;
  const s = sectionById(x.section);
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : String(e), "err");

  if (editing)
    return (
      <>
        <PageHeader path={["methodology", String(x.id), "edit"]} title={`Edit “${x.title}”`} />
        <LibraryForm
          initial={x}
          draftKey={`library:${x.id}`}
          onCancel={() => setEditing(false)}
          onSubmit={async (d) => {
            const { title, section, topic, summary, formula, content_md, strategy_id, tags, pinned, visibility } = d;
            const r = await api<{ item: LibraryItem }>(`r/library/${x.id}`, { method: "PATCH", body: { title, section, topic, summary, formula, content_md, strategy_id, tags, pinned, visibility } });
            setData({ item: r.item });
            setEditing(false);
            emitChange();
            toast("saved");
          }}
        />
      </>
    );

  return (
    <div className="mx-auto max-w-3xl">
      <Back section={x.section} />
      <PageHeader
        path={["methodology", (x.topic || s.tab).toLowerCase()]}
        title={x.title}
        sub={x.summary}
        actions={
          <>
            {canEdit && <Btn size="sm" onClick={() => setEditing(true)}>✎ edit</Btn>}
            {canEdit && (
              <Btn size="sm" onClick={() => {
                api<{ item: LibraryItem }>(`r/library/${x.id}`, { method: "PATCH", body: { pinned: !x.pinned, _silent: true } }).then((r) => setData({ item: r.item }), fail);
              }}>{x.pinned ? "☆ unpin" : "★ pin"}</Btn>
            )}
            <Btn size="sm" title="Copy a link you can paste into any note" onClick={() => { navigator.clipboard.writeText(`[[math:${x.id}|${x.title}]]`); toast("link copied, paste it into any note", "info"); }}>⧉ copy link for notes</Btn>
            {canEdit && (x.created_by === me.id || isAdmin) && (
              <Btn size="sm" variant="danger" onClick={async () => {
                if (!(await confirm(say(`rm methodology/${x.id}.md?`, `Delete "${x.title}"?`)))) return;
                try {
                  await api(`r/library/${x.id}`, { method: "DELETE" });
                  emitChange();
                  router.push(`/vault/methodology?tab=${x.section}`);
                } catch (e) { fail(e); }
              }}>{say("rm", "delete")}</Btn>
            )}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-v-muted">
        <span className="flex items-center gap-1.5"><Avatar name={x.author} color={x.author_color} size={18} /> {x.author}</span>
        <Chip>{s.icon} {s.tab}</Chip>
        {x.visibility === "private" && <Chip color="var(--v-warn)">🔒 private</Chip>}
        {x.strategy_name && <Link href={`/vault/strategies/${x.strategy_slug}`} className="text-v-fn hover:underline">λ {x.strategy_name}</Link>}
        <span>{x.updated_at !== x.created_at ? "edited" : "added"} {fmt.rel(x.updated_at)}</span>
        <Tags tags={x.tags} />
      </div>
      {x.formula && <Panel><Formula src={x.formula} className="vm-big" /></Panel>}
      {x.content_md.trim() && <Panel className={x.formula ? "mt-4" : undefined}><MathMarkdown className="vm-text">{x.content_md}</MathMarkdown></Panel>}
      {x.visibility !== "private" && <Panel title={`discussion (${x.comment_count})`} className="mt-6"><Comments type="library" id={x.id} /></Panel>}
    </div>
  );
}

export default function LibraryItemPage() {
  const { id } = useParams<{ id: string }>();
  if (/^\d+$/.test(id)) return <Own key={id} id={id} />;
  const card = refBySlug(id);
  return card ? <Reference card={card} /> : <ErrorBox error="There is no page here. It may have been renamed." />;
}
