"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { api, emitChange, useFetch, useTabTitle } from "@/lib/vault/client";
import type { Dataset, Experiment } from "@/lib/vault/types";
import DatasetData from "@/components/vault/DatasetData";
import DatasetForm from "@/components/vault/forms/DatasetForm";
import Markdown from "@/components/vault/Markdown";
import { Comments, CustomFieldsView } from "@/components/vault/parts";
import { useVault } from "@/components/vault/VaultContext";
import { Btn, CodeLines, ErrorBox, K, Loading, P, PageHeader, Panel, S, Tags, VerdictBadge, useSay } from "@/components/vault/ui";

export default function DatasetPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { fmt, toast, confirm, canEdit, me, isAdmin, lang } = useVault();
  const say = useSay();
  const { data, error, setData } = useFetch<{ item: Dataset }>(`r/datasets/${id}`);
  const exps = useFetch<{ items: Experiment[] }>(`r/experiments?dataset_id=${id}&limit=200`);
  const [editing, setEditing] = useState(false);
  const d = data?.item;
  useTabTitle(d ? `${d.name.slice(0, 20)}.yaml` : null);
  if (error) return <ErrorBox error={error} />;
  if (!d) return <Loading />;

  if (editing)
    return (
      <>
        <PageHeader path={["datasets", String(d.id), "edit"]} title={`vim ${d.name}`} />
        <DatasetForm initial={d} onCancel={() => setEditing(false)} onSubmit={async (x) => {
          const r = await api<{ item: Dataset }>(`r/datasets/${d.id}`, { method: "PATCH", body: x });
          setData({ item: r.item });
          setEditing(false);
          emitChange();
          toast("saved");
        }} />
      </>
    );

  const y = (k: string, v: React.ReactNode) => (
    <span><span className="text-v-accent">{k}</span><P>: </P>{v}</span>
  );
  const sv = (v: string | null | undefined) => (v ? <S>{v}</S> : <K>~</K>);

  return (
    <>
      <PageHeader
        path={["datasets", String(d.id)]}
        title={`⛁ ${d.name}`}
        sub={<Tags tags={d.tags} />}
        actions={
          <>
            {canEdit && <Btn size="sm" onClick={() => setEditing(true)}>✎ edit</Btn>}
            {(d.created_by === me.id || isAdmin) && (
              <Btn size="sm" variant="danger" onClick={async () => {
                if (!(await confirm(`${say("rm dataset", "Delete dataset")} "${d.name}"? Linked experiments are kept but unlinked.`))) return;
                await api(`r/datasets/${d.id}`, { method: "DELETE" });
                emitChange();
                router.push("/vault/datasets");
              }}>{say("rm", "delete")}</Btn>
            )}
          </>
        }
      />
      <div className="grid gap-v lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel file="dataset.yaml" bodyClass="py-2">
          <CodeLines lines={[
            y("name", <S>{d.name}</S>),
            y("data_kind", <S>{d.data_kind ?? "ohlcv"}</S>),
            y("vendor", sv(d.vendor)),
            y("symbols", <span>[{d.symbols.map((s, i) => <span key={s}>{i > 0 && ", "}<S>{s}</S></span>)}]</span>),
            y("bar_type", sv(d.bar_type)),
            y("resolution", sv(d.resolution)),
            y("roll_method", sv(d.roll_method)),
            y("adjustment", sv(d.adjustment)),
            y("session", sv(d.session)),
            y("timezone", sv(d.timezone)),
            y("range", d.start_date || d.end_date ? <S>{d.start_date ?? "?"} .. {d.end_date ?? "?"}</S> : <K>~</K>),
            y("location", sv(d.location)),
            y("registered_by", <S>{d.author ?? "?"}</S>),
            y("registered_at", <S>{fmt.date(d.created_at)}</S>),
          ]} />
          {Object.keys(d.custom ?? {}).length > 0 && <div className="mt-3 border-t border-v-border pt-2"><CustomFieldsView resource="datasets" value={d.custom} /></div>}
        </Panel>
        <Panel file="DATA_QUALITY.md"><Markdown>{d.quality_notes}</Markdown></Panel>
      </div>
      <DatasetData d={d} />
      <Panel title={`experiments using this dataset (${exps.data?.items.length ?? d.experiment_count})`} className="mt-4">
        {!exps.data?.items.length ? <div className="text-xs text-v-cmt">{lang.comment} none yet</div> : exps.data.items.map((e) => (
          <Link key={e.id} href={`/vault/experiments/${e.id}`} className="flex items-center gap-2 py-0.5 text-xs hover:text-v-accent">
            #{e.id} {e.title} <span className="text-v-cmt">{e.strategy_name}</span> <span className="ml-auto"><VerdictBadge verdict={e.verdict} /></span>
          </Link>
        ))}
      </Panel>
      <Panel title="discussion" className="mt-4"><Comments type="dataset" id={d.id} /></Panel>
    </>
  );
}
