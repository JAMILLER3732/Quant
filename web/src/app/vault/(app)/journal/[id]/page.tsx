"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { kindById } from "@/lib/vault/config";
import { api, emitChange, useFetch, useTabTitle } from "@/lib/vault/client";
import type { Entry } from "@/lib/vault/types";
import EntryForm from "@/components/vault/forms/EntryForm";
import { PlainAsCode } from "@/components/vault/CodeView";
import { Comments, CustomFieldsView } from "@/components/vault/parts";
import { useVault } from "@/components/vault/VaultContext";
import { Avatar, Btn, Chip, ErrorBox, KindBadge, Loading, PageHeader, Panel, Tags, useSay } from "@/components/vault/ui";

export default function EntryPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { config, fmt, toast, confirm, canEdit, me, isAdmin, lang } = useVault();
  const say = useSay();
  const { data, error, setData } = useFetch<{ item: Entry }>(`r/entries/${id}`);
  const [editing, setEditing] = useState(false);
  const e = data?.item;
  useTabTitle(e ? `${e.title.slice(0, 24)}.md` : null);
  if (error) return <ErrorBox error={error} />;
  if (!e) return <Loading what="cat" />;
  const k = kindById(config, e.kind);
  const mine = e.created_by === me.id;

  if (editing)
    return (
      <>
        <PageHeader path={["journal", String(e.id), "edit"]} title={`vim ${e.title}`} />
        <EntryForm
          initial={e}
          draftKey={`entry:${e.id}`}
          onCancel={() => setEditing(false)}
          onSubmit={async (d) => {
            const r = await api<{ item: Entry }>(`r/entries/${e.id}`, { method: "PATCH", body: d });
            setData({ item: r.item });
            setEditing(false);
            emitChange();
            toast("saved");
          }}
        />
      </>
    );

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        path={["journal", String(e.id)]}
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span style={{ color: k.color }}>{k.icon}</span> {e.title}
          </span>
        }
        actions={
          <>
            {canEdit && (e.visibility === "team" || mine) && <Btn size="sm" onClick={() => setEditing(true)}>✎ edit</Btn>}
            {canEdit && (
              <Btn size="sm" onClick={async () => {
                const r = await api<{ item: Entry }>(`r/entries/${e.id}`, { method: "PATCH", body: { pinned: !e.pinned, _silent: true } });
                setData({ item: r.item });
              }}>{e.pinned ? "☆ unpin" : "★ pin"}</Btn>
            )}
            <Btn size="sm" onClick={() => { navigator.clipboard.writeText(`[[entry:${e.id}]]`); toast("reference copied: [[entry:" + e.id + "]]", "info"); }}>⧉ ref</Btn>
            {(mine || isAdmin) && (
              <Btn size="sm" variant="danger" onClick={async () => {
                if (!(await confirm(say(`rm journal/${e.id}.md "${e.title}"?`, `Delete "${e.title}"?`)))) return;
                await api(`r/entries/${e.id}`, { method: "DELETE" });
                emitChange();
                router.push("/vault/journal");
              }}>{say("rm", "delete")}</Btn>
            )}
          </>
        }
      />
      <Panel bodyClass="py-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span className="flex items-center gap-1.5"><Avatar name={e.author} color={e.author_color} size={18} /> {e.author}</span>
          <KindBadge kind={e.kind} />
          {e.visibility === "private" && <Chip color="var(--v-warn)">🔒 private</Chip>}
          {e.confidence && <span className="text-v-muted">confidence <span className="text-v-num">{"●".repeat(e.confidence)}{"○".repeat(5 - e.confidence)}</span></span>}
          {e.strategy_name && <Link href={`/vault/strategies/${e.strategy_slug}`} className="text-v-fn hover:underline">λ {e.strategy_name}</Link>}
          {e.experiment_id && <Link href={`/vault/experiments/${e.experiment_id}`} className="text-v-fn hover:underline">⚗ #{e.experiment_id} {e.experiment_title}</Link>}
          <span className="text-v-muted">created {fmt.datetime(e.created_at)}</span>
          {e.updated_at !== e.created_at && <span className="text-v-cmt">edited {fmt.rel(e.updated_at)}</span>}
          <Tags tags={e.tags} />
        </div>
      </Panel>
      {Object.keys(e.custom ?? {}).length > 0 && (
        <Panel title="custom fields" className="mt-4"><CustomFieldsView resource="entries" value={e.custom} /></Panel>
      )}
      <article className="mt-4 rounded-v border border-v-border bg-v-bg px-5 py-4">
        <PlainAsCode text={e.content_md ?? ""} initial="text" empty="empty note" />
      </article>
      <Panel title={`discussion (${e.comment_count})`} className="mt-6">
        {e.visibility === "private" ? <span className="text-xs text-v-cmt">{lang.comment} private entries have no discussion</span> : <Comments type="entry" id={e.id} />}
      </Panel>
    </div>
  );
}
