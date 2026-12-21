"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import clsx from "clsx";
import { api, emitChange, useFetch, useIsPhone, useTabTitle } from "@/lib/vault/client";
import { fileName } from "@/lib/vault/lang";
import type { Strategy } from "@/lib/vault/types";
import { useVault } from "@/components/vault/VaultContext";
import { Avatar, Btn, Chip, ErrorBox, Input, Loading, PageHeader, Select, Tags } from "@/components/vault/ui";

export default function PipelinePage() {
  useTabTitle("pipeline.kanban");
  const { config, lang, prefs, fmt, toast, canEdit } = useVault();
  const { data, error, reload, setData } = useFetch<{ items: Strategy[] }>("r/strategies?limit=1000&sort=priority&dir=asc");
  const phone = useIsPhone();
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [owner, setOwner] = useState("");
  const [showRetired, setShowRetired] = useState(true);
  const [compact, setCompact] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
  useEffect(() => setCompact(localStorage.getItem("vault-kanban-compact") === "1"), []);

  const items = (data?.items ?? []).filter(
    (s) =>
      (!q || `${s.name} ${s.summary} ${s.tags.join(" ")} ${s.instruments.join(" ")}`.toLowerCase().includes(q.toLowerCase())) &&
      (!owner || String(s.owner_id) === owner)
  );
  const owners = [...new Map((data?.items ?? []).filter((s) => s.owner_id).map((s) => [s.owner_id, s.owner_name])).entries()];
  const stages = config.stages.filter((s) => showRetired || s.id !== "retired");

  const move = async (id: number, stageId: string) => {
    if (!data) return;
    const st = data.items.find((x) => x.id === id);
    if (!st || st.stage === stageId) return;
    setData({ items: data.items.map((x) => (x.id === id ? { ...x, stage: stageId } : x)) }); // optimistic
    try {
      await api(`r/strategies/${id}`, { method: "PATCH", body: { stage: stageId } });
      toast(`${st.name} → ${config.stages.find((s) => s.id === stageId)?.label}`);
      emitChange();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
      reload();
    }
  };

  const drop = (stageId: string) => {
    if (drag !== null) move(drag, stageId);
    setDrag(null);
    setOver(null);
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        path={["pipeline"]}
        title="pipeline.kanban"
        sub={canEdit ? (phone ? "swipe across the stages; use the menu on a card to move it" : "drag cards between columns to move a strategy through the research pipeline") : "read-only view"}
        actions={
          <>
            <Input placeholder="filter…" value={q} onChange={(e) => setQ(e.target.value)} className="w-40" />
            <div className="w-36">
              <Select value={owner} onChange={setOwner} placeholder="owner: *" options={owners.map(([id, n]) => ({ value: String(id), label: n ?? "?" }))} />
            </div>
            <Btn size="sm" onClick={() => setShowRetired(!showRetired)}>{showRetired ? "hide" : "show"} retired</Btn>
            <Btn size="sm" onClick={() => { setCompact(!compact); localStorage.setItem("vault-kanban-compact", compact ? "0" : "1"); }}>{compact ? "detailed" : "compact"}</Btn>
            {canEdit && <Btn size="sm" variant="primary" href="/vault/strategies/new">+ strategy</Btn>}
          </>
        }
      />
      {error && <ErrorBox error={error} />}
      {!data ? (
        !error && <Loading />
      ) : (
        <div className="v-board flex gap-3 overflow-x-auto pb-4">
          {stages.map((st, i) => {
            const list = items.filter((s) => s.stage === st.id);
            return (
              <div
                key={st.id}
                onDragOver={(e) => { if (canEdit) { e.preventDefault(); setOver(st.id); } }}
                onDragLeave={() => setOver((o) => (o === st.id ? null : o))}
                onDrop={() => drop(st.id)}
                className={clsx("v-stage flex w-64 shrink-0 flex-col rounded-v border bg-v-bg2/60 transition-colors", over === st.id ? "border-v-accent bg-v-bg3" : "border-v-border")}
              >
                <div className="border-b border-v-border px-3 py-2 text-xs" style={{ boxShadow: `inset 0 2px 0 ${st.color}` }}>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold" style={{ color: st.color }}>
                      {String(i).padStart(2, "0")}_{st.label}
                    </span>
                    <span className="text-v-muted">{list.length}</span>
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-[10px] text-v-cmt" title={st.description}>{lang.comment} {st.description}</div>
                </div>
                <div className="flex min-h-24 flex-1 flex-col gap-2 p-2">
                  {list.map((s) => {
                    const gates = st.gates.length ? st.gates.filter((g) => s.checklist?.[`${st.id}::${g}`]).length : 0;
                    return (
                      <div
                        key={s.id}
                        draggable={canEdit}
                        onDragStart={() => setDrag(s.id)}
                        onDragEnd={() => { setDrag(null); setOver(null); }}
                        className={clsx("rounded-v border border-v-border bg-v-bg p-2 text-xs hover:border-v-accent", canEdit && "cursor-grab active:cursor-grabbing", drag === s.id && "opacity-40")}
                      >
                        <div className="flex items-start gap-1.5">
                          {s.pinned && <span className="text-v-warn">★</span>}
                          <Link href={`/vault/strategies/${s.slug}`} className="min-w-0 flex-1 break-words font-semibold text-v-fn hover:underline">
                            {fileName(s.name, lang, prefs.naming)}
                          </Link>
                          <span className={clsx("text-[10px]", s.priority === 0 ? "text-v-err" : s.priority === 1 ? "text-v-warn" : "text-v-muted")}>P{s.priority}</span>
                        </div>
                        {!compact && (
                          <>
                            {s.summary && <div className="mt-1 line-clamp-2 text-v-muted">{s.summary}</div>}
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {s.instruments.slice(0, 4).map((x) => <Chip key={x} color="var(--v-type)">{x}</Chip>)}
                              {s.timeframe && <Chip>{s.timeframe}</Chip>}
                              {s.status !== "active" && <Chip color="var(--v-warn)">{s.status}</Chip>}
                            </div>
                            <div className="mt-1"><Tags tags={s.tags.slice(0, 3)} /></div>
                          </>
                        )}
                        <div className="mt-1.5 flex items-center gap-2 text-[10px] text-v-muted">
                          {s.owner_name && <Avatar name={s.owner_name} size={14} />}
                          <span>{"⚗\uFE0E"} {s.experiment_count}</span>
                          {s.best_sharpe !== null && <span>SR {fmt.num(s.best_sharpe, 2)}</span>}
                          {st.gates.length > 0 && (
                            <span className={clsx("ml-auto", gates === st.gates.length ? "text-v-ok" : "")}>{"☑\uFE0E"} {gates}/{st.gates.length}</span>
                          )}
                        </div>
                        {/* dragging doesn't work by touch, so touch screens get a menu */}
                        {canEdit && (
                          <select
                            className="v-touch mt-2 w-full rounded-v border border-v-border bg-v-bg2 px-2 py-1 text-v-muted"
                            aria-label={`Move ${s.name} to another stage`}
                            value={st.id}
                            onChange={(e) => move(s.id, e.target.value)}
                          >
                            {config.stages.map((x) => <option key={x.id} value={x.id}>{x.id === st.id ? `stage: ${x.label}` : `move to ${x.label}`}</option>)}
                          </select>
                        )}
                      </div>
                    );
                  })}
                  {canEdit && (
                    <Link href={`/vault/strategies/new?stage=${st.id}`} className="v-tap rounded-v border border-dashed border-v-border py-1 text-center text-[11px] text-v-cmt hover:border-v-accent hover:text-v-accent">
                      + add
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
