"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { stageById } from "@/lib/vault/config";
import { api, emitChange, useFetch, useTabTitle } from "@/lib/vault/client";
import { fileName, pascal } from "@/lib/vault/lang";
import { equityCurve } from "@/lib/vault/metrics";
import type { Activity, Entry, Experiment, Strategy } from "@/lib/vault/types";
import { useVault } from "@/components/vault/VaultContext";
import StrategyForm from "@/components/vault/forms/StrategyForm";
import Markdown from "@/components/vault/Markdown";
import { PlainAsCode } from "@/components/vault/CodeView";
import { LineChart, seriesColor } from "@/components/vault/Charts";
import { ActivityList, Comments, CustomFieldsView, formatMetric, metricTone, ParamsView } from "@/components/vault/parts";
import { Btn, Chip, CodeLines, Cmt, Empty, ErrorBox, K, KindBadge, Loading, N, P, PageHeader, Panel, S, StageBadge, T, TabBar, Tags, VerdictBadge, F, useSay } from "@/components/vault/ui";

type TabId = "overview" | "gates" | "experiments" | "journal" | "discussion" | "history";

export default function StrategyPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const v = useVault();
  const say = useSay();
  const { config, lang, prefs, fmt, toast, confirm, canEdit, me, isAdmin } = v;
  const { data, error, reload, setData } = useFetch<{ item: Strategy }>(`r/strategies/${slug}`);
  const s = data?.item;
  const exps = useFetch<{ items: Experiment[] }>(s ? `r/experiments?strategy_id=${s.id}&full=1&limit=200` : null);
  const entries = useFetch<{ items: Entry[] }>(s ? `r/entries?strategy_id=${s.id}&limit=200` : null);
  const history = useFetch<{ activity: Activity[] }>(s ? `activity?type=strategy&id=${s.id}&limit=100` : null);
  const [tab, setTab] = useState<TabId>("overview");
  const [editing, setEditing] = useState(false);
  useTabTitle(s ? fileName(s.name, lang, prefs.naming) : null);

  // Throws when the save fails: the edit form relies on that to stay open with the text in it.
  const save = async (body: Record<string, unknown>, msg?: string) => {
    if (!s) return;
    const r = await api<{ item: Strategy }>(`r/strategies/${s.id}`, { method: "PATCH", body });
    setData({ item: r.item });
    emitChange();
    history.reload();
    if (msg) toast(msg);
    if (r.item.slug !== slug) router.replace(`/vault/strategies/${r.item.slug}`);
  };
  const patch = async (body: Record<string, unknown>, msg?: string) => {
    try {
      await save(body, msg);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    }
  };
  // Gate ticks show at once and are saved one after another, so quick taps don't undo each other.
  const gateQueue = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef<Strategy | undefined>(undefined);
  useEffect(() => {
    latest.current = s;
  }, [s]);
  const tick = (key: string, on: boolean) => {
    const cur = latest.current;
    if (!cur) return;
    const next = { ...cur, checklist: { ...(cur.checklist ?? {}), [key]: on } };
    latest.current = next;
    setData({ item: next });
    gateQueue.current = gateQueue.current.then(async () => {
      try {
        await api(`r/strategies/${cur.id}`, { method: "PATCH", body: { checklist: next.checklist, _silent: true } });
      } catch (e) {
        toast(e instanceof Error ? e.message : String(e), "err");
        reload();
      }
    });
  };

  const stageIdx = s ? config.stages.findIndex((x) => x.id === s.stage) : -1;
  const stage = s ? stageById(config, s.stage) : null;
  const gateKey = (stageId: string, g: string) => `${stageId}::${g}`;
  const gatesDone = stage ? stage.gates.filter((g) => s?.checklist?.[gateKey(stage.id, g)]).length : 0;

  const move = async (dir: 1 | -1) => {
    if (!s || stageIdx < 0) return;
    const target = config.stages[stageIdx + dir];
    if (!target) return;
    if (dir === 1 && stage && gatesDone < stage.gates.length) {
      const ok = await confirm(`${stage.gates.length - gatesDone} gate(s) for "${stage.label}" are unchecked. Promote to "${target.label}" anyway?`, false);
      if (!ok) return;
    }
    await patch({ stage: target.id }, `moved to ${target.label}`);
  };

  const curves = useMemo(() => {
    return (exps.data?.items ?? [])
      .filter((e) => (e.trades?.length ?? 0) > 1)
      .slice(0, 9)
      .map((e, i) => ({ name: `#${e.id} ${e.title}`, color: seriesColor(i), values: equityCurve(e.trades ?? []).equity }));
  }, [exps.data]);

  if (error) return <ErrorBox error={error} />;
  if (!s || !stage) return <Loading what="open" />;

  const file = fileName(s.name, lang, prefs.naming);
  const cls = pascal(s.name);
  const ind = lang.open || lang.id === "python" || lang.id === "julia" ? "    " : "";
  const attr = (k: string, val: React.ReactNode) => (
    <span>
      {ind}
      <span className="text-v-accent">{k}</span>
      <P>{lang.assign}</P>
      {val}
      {lang.id === "rust" || lang.id === "go" || lang.id === "typescript" ? <P>,</P> : lang.id === "cpp" || lang.id === "csharp" ? <P>;</P> : null}
    </span>
  );
  const arr = (xs: string[]) => (
    <span>
      [{xs.map((x, i) => <span key={x}>{i > 0 && ", "}<S>{lang.str(x)}</S></span>)}]
    </span>
  );
  const header: React.ReactNode[] = [
    <Cmt key="h">{file} — {s.summary || "no summary"}</Cmt>,
    <Cmt key="a">author: {s.author ?? "?"} · owner: {s.owner_name ?? "unassigned"} · created {fmt.date(s.created_at)}</Cmt>,
    <span key="i">{lang.importLine("Strategy")}</span>,
    "",
    <span key="c">
      <K>{lang.kwDecl}</K>{lang.id === "pine" || lang.id === "r" ? <S>{lang.str(cls)}</S> : <> <T>{cls}</T></>}
      {lang.typeDecl && <>{/^[(),]/.test(lang.typeDecl) ? "" : " "}<span className={lang.id === "pine" || lang.id === "r" ? "" : "text-v-type"}>{lang.typeDecl}</span></>}
      {lang.open && <> {lang.open}</>}
    </span>,
    attr("stage", <S>{lang.str(stage.label)}</S>),
    attr("status", <S>{lang.str(s.status)}</S>),
    attr("priority", <N>{s.priority}</N>),
    attr("version", <S>{lang.str(s.version)}</S>),
    attr("instruments", arr(s.instruments)),
    attr("timeframe", s.timeframe ? <S>{lang.str(s.timeframe)}</S> : <K>{lang.nil}</K>),
    attr("session", s.session ? <S>{lang.str(s.session)}</S> : <K>{lang.nil}</K>),
    attr("style", s.style ? <S>{lang.str(s.style)}</S> : <K>{lang.nil}</K>),
    attr("experiments", <N>{s.experiment_count}</N>),
    ...(lang.close ? [<span key="e">{lang.close}</span>] : []),
  ];

  if (editing)
    return (
      <>
        <PageHeader path={["strategies", s.slug, "edit"]} title={`vim ${file}`} />
        <StrategyForm
          initial={s}
          draftKey={`strategy:${s.id}`}
          onCancel={() => setEditing(false)}
          onSubmit={async (d) => {
            await save(d as Record<string, unknown>, "saved");
            setEditing(false);
          }}
        />
      </>
    );

  return (
    <>
      <PageHeader
        path={["strategies", s.slug]}
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span className="min-w-0">
              {s.pinned && <span className="text-v-warn">★ </span>}
              {s.name}
            </span>
            <StageBadge stage={s.stage} />
            {s.status !== "active" && <Chip color="var(--v-warn)">{s.status}</Chip>}
          </span>
        }
        sub={<Tags tags={s.tags} />}
        actions={
          canEdit && (
            <>
              <Btn size="sm" disabled={stageIdx <= 0} onClick={() => move(-1)} title="demote">
                ← {stageIdx > 0 ? config.stages[stageIdx - 1].label : ""}
              </Btn>
              <Btn size="sm" variant="primary" disabled={stageIdx < 0 || stageIdx >= config.stages.length - 1} onClick={() => move(1)} title="promote">
                {stageIdx >= 0 && stageIdx < config.stages.length - 1 ? config.stages[stageIdx + 1].label : "—"} →
              </Btn>
              <Btn size="sm" onClick={() => patch({ pinned: !s.pinned, _silent: true }, s.pinned ? "unpinned" : "pinned")}>{s.pinned ? "☆ unpin" : "★ pin"}</Btn>
              <Btn size="sm" onClick={() => setEditing(true)}>✎ edit</Btn>
              <Btn size="sm" href={`/vault/experiments/new?strategy=${s.id}`}>{say("+ run", "+ test run")}</Btn>
              <Btn size="sm" href={`/vault/journal/new?strategy=${s.id}`}>+ note</Btn>
              {(s.created_by === me.id || isAdmin) && (
                <Btn
                  size="sm"
                  variant="danger"
                  onClick={async () => {
                    if (!(await confirm(`${say(`rm ${file}?`, `Delete "${s.name}"?`)} Experiments and journal entries stay but are unlinked.`))) return;
                    await api(`r/strategies/${s.id}`, { method: "DELETE" });
                    emitChange();
                    toast(`deleted ${s.name}`);
                    router.push("/vault/strategies");
                  }}
                >
                  {say("rm", "delete")}
                </Btn>
              )}
            </>
          )
        }
      />

      <div className="grid gap-v xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <Panel file={file} bodyClass="py-3">
            <CodeLines lines={header} />
          </Panel>

          <TabBar<TabId>
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "overview", label: "overview" },
              { id: "gates", label: `gates ${gatesDone}/${stage.gates.length}` },
              { id: "experiments", label: `experiments (${exps.data?.items.length ?? s.experiment_count})` },
              { id: "journal", label: `journal (${entries.data?.items.length ?? s.entry_count})` },
              { id: "discussion", label: `discussion (${s.comment_count})` },
              { id: "history", label: "history" },
            ]}
          />

          {tab === "overview" && (
            <div className="space-y-4">
              <Panel title={say("hypothesis", "The idea")}>
                <PlainAsCode text={s.hypothesis ?? ""} kind="doc" empty={say("TODO: state a falsifiable hypothesis", "no idea written yet — click edit to add one")} />
              </Panel>
              <div className="grid gap-v md:grid-cols-2">
                <Panel title={<span>{say("", "Getting in · ")}<F>entry</F>()</span>}>
                  <PlainAsCode text={s.entry_rules ?? ""} empty="no entry rules yet" />
                </Panel>
                <Panel title={<span>{say("", "Getting out · ")}<F>exit</F>()</span>}>
                  <PlainAsCode text={s.exit_rules ?? ""} empty="no exit rules yet" />
                </Panel>
              </div>
              <Panel title={<span>{say("", "Risk · ")}<F>risk</F>()</span>}>
                <PlainAsCode text={s.risk_rules ?? ""} empty="no risk rules yet" />
              </Panel>
              <Panel title="params">
                <ParamsView params={s.params} />
              </Panel>
              {Object.keys(s.custom ?? {}).length > 0 && (
                <Panel title="custom fields">
                  <CustomFieldsView resource="strategies" value={s.custom} />
                </Panel>
              )}
              <Panel file="NOTES.md">
                <Markdown>{s.notes_md}</Markdown>
              </Panel>
            </div>
          )}

          {tab === "gates" && (
            <div className="space-y-3">
              {config.stages.map((st, i) => {
                const done = st.gates.filter((g) => s.checklist?.[gateKey(st.id, g)]).length;
                const current = st.id === s.stage;
                return (
                  <Panel
                    key={st.id}
                    className={current ? "ring-1 ring-v-accent" : i < stageIdx ? "opacity-80" : "opacity-60"}
                    title={<span style={{ color: st.color }}>{String(i).padStart(2, "0")} {st.label}{current ? "  ← HEAD" : ""}</span>}
                    actions={<span className="text-v-muted">{done}/{st.gates.length}</span>}
                  >
                    <div className="mb-2 text-xs text-v-cmt">{lang.comment} {st.description}</div>
                    {st.gates.length === 0 && <div className="text-xs text-v-cmt">{lang.comment} no gates configured for this stage</div>}
                    {st.gates.map((g) => {
                      const k = gateKey(st.id, g);
                      const checked = !!s.checklist?.[k];
                      return (
                        <label key={g} className="v-line flex cursor-pointer items-center gap-2 py-0.5 text-sm">
                          <input
                            type="checkbox"
                            disabled={!canEdit}
                            checked={checked}
                            onChange={() => tick(k, !checked)}
                            style={{ accentColor: "var(--v-ok)" }}
                          />
                          <span className={checked ? "text-v-ok line-through decoration-v-ok/40" : ""}>{g}</span>
                        </label>
                      );
                    })}
                  </Panel>
                );
              })}
              {isAdmin && <div className="text-xs text-v-cmt">{lang.comment} edit stages and their gates in <Link className="underline" href="/vault/workspace">workspace.config</Link></div>}
            </div>
          )}

          {tab === "experiments" && (
            <div className="space-y-4">
              {curves.length > 0 && (
                <Panel title="equity curves (overlay)">
                  <LineChart series={curves} height={300} />
                </Panel>
              )}
              {exps.loading && !exps.data ? (
                <Loading />
              ) : !exps.data?.items.length ? (
                <Empty cmd={`ls experiments/ --strategy=${s.slug}`}>{canEdit && <Btn variant="primary" href={`/vault/experiments/new?strategy=${s.id}`}>+ log a run</Btn>}</Empty>
              ) : (
                <div className="v-cards overflow-x-auto rounded-v border border-v-border">
                  <table className="min-w-full text-xs">
                    <thead className="bg-v-bg2 text-left text-v-muted">
                      <tr>
                        <th className="px-3 py-1.5 font-normal">run</th>
                        <th className="px-3 py-1.5 font-normal">type / sample</th>
                        <th className="px-3 py-1.5 font-normal">verdict</th>
                        {prefs.experimentColumns.map((k) => (
                          <th key={k} className="px-3 py-1.5 text-right font-normal">{config.metrics.find((m) => m.key === k)?.label ?? k}</th>
                        ))}
                        <th className="px-3 py-1.5 font-normal">when</th>
                      </tr>
                    </thead>
                    <tbody>
                      {exps.data.items.map((e) => (
                        <tr key={e.id} className="border-t border-v-border/60 hover:bg-v-bg3">
                          <td className="px-3 py-row">
                            <Link className="text-v-fn hover:underline" href={`/vault/experiments/${e.id}`}>#{e.id} {e.title}</Link>
                            {e.code_ref && <span className="ml-1 text-v-cmt">@{e.code_ref.slice(0, 10)}</span>}
                          </td>
                          <td className="px-3 py-row text-v-muted">{e.run_type} · {e.sample}</td>
                          <td className="px-3 py-row"><VerdictBadge verdict={e.verdict} /></td>
                          {prefs.experimentColumns.map((k) => {
                            const def = config.metrics.find((m) => m.key === k);
                            return <td key={k} data-l={def?.label ?? k} className={`px-3 py-row text-right tabular-nums ${metricTone(def, e.metrics?.[k]) ?? "text-v-num"}`}>{formatMetric(fmt, def, e.metrics?.[k])}</td>;
                          })}
                          <td className="px-3 py-row text-v-muted">{fmt.rel(e.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {(exps.data?.items.length ?? 0) > 1 && (
                <Btn size="sm" href={`/vault/experiments/compare?ids=${exps.data!.items.slice(0, 6).map((e) => e.id).join(",")}`}>⇄ compare latest {Math.min(6, exps.data!.items.length)}</Btn>
              )}
            </div>
          )}

          {tab === "journal" && (
            <div className="space-y-2">
              {!entries.data?.items.length ? (
                <Empty cmd={`grep -r "${s.slug}" journal/`}>{canEdit && <Btn variant="primary" href={`/vault/journal/new?strategy=${s.id}`}>+ write an entry</Btn>}</Empty>
              ) : (
                entries.data.items.map((e) => (
                  <Link key={e.id} href={`/vault/journal/${e.id}`} className="block rounded-v border border-v-border bg-v-bg2/60 px-3 py-2 hover:border-v-accent">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <KindBadge kind={e.kind} />
                      <span className="font-semibold text-v-fg">{e.title}</span>
                      <span className="ml-auto text-v-cmt">{e.author} · {fmt.rel(e.created_at)}</span>
                    </div>
                    <div className="mt-1 line-clamp-2 text-xs text-v-muted">{e.content_md.slice(0, 280)}</div>
                  </Link>
                ))
              )}
            </div>
          )}

          {tab === "discussion" && (
            <Panel title="code review">
              <Comments type="strategy" id={s.id} />
            </Panel>
          )}

          {tab === "history" && (
            <Panel title={`git log -- ${file}`}>
              {history.data ? <ActivityList items={history.data.activity} /> : <Loading />}
            </Panel>
          )}
        </div>

        <aside className="space-y-4">
          <Panel title="pipeline position">
            <div className="space-y-1">
              {config.stages.map((st, i) => (
                <button
                  key={st.id}
                  disabled={!canEdit || st.id === s.stage}
                  onClick={() => patch({ stage: st.id }, `moved to ${st.label}`)}
                  className="v-line flex w-full items-center gap-2 text-left text-xs disabled:cursor-default"
                >
                  <span className="w-4 text-center" style={{ color: st.color }}>{i < stageIdx ? "✓" : i === stageIdx ? "▶" : "○"}</span>
                  <span className={st.id === s.stage ? "font-semibold" : i < stageIdx ? "text-v-muted" : "text-v-cmt hover:text-v-fg"} style={st.id === s.stage ? { color: st.color } : undefined}>
                    {st.label}
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-v bg-v-bg3">
              <div className="h-full" style={{ width: `${stage.gates.length ? (gatesDone / stage.gates.length) * 100 : 100}%`, background: stage.color }} />
            </div>
            <div className="mt-1 text-[11px] text-v-muted">current stage gates: {gatesDone}/{stage.gates.length}</div>
          </Panel>
          <Panel title="metadata">
            <dl className="space-y-1 text-xs">
              {[
                ["owner", s.owner_name ?? "—"],
                ["author", s.author ?? "—"],
                ["created", fmt.datetime(s.created_at)],
                ["modified", fmt.rel(s.updated_at)],
                ["runs", String(s.experiment_count)],
                ["best sharpe", s.best_sharpe !== null ? fmt.num(s.best_sharpe, 2) : "—"],
                ["journal", String(s.entry_count)],
              ].map(([k, val]) => (
                <div key={k} className="flex justify-between gap-2">
                  <dt className="text-v-muted">{k}</dt>
                  <dd className="truncate text-right">{val}</dd>
                </div>
              ))}
              {s.repo_url && (
                <div className="flex justify-between gap-2">
                  <dt className="text-v-muted">repo</dt>
                  <dd className="truncate"><a className="text-v-accent underline" href={s.repo_url} target="_blank" rel="noreferrer">{s.repo_url.replace(/^https?:\/\//, "")}</a></dd>
                </div>
              )}
            </dl>
          </Panel>
          <Panel title="instruments">
            {s.instruments.length === 0 ? (
              <span className="text-xs text-v-cmt">{lang.comment} none</span>
            ) : (
              <div className="space-y-1 text-xs">
                {s.instruments.map((sym) => {
                  const ins = config.instruments.find((i) => i.symbol === sym);
                  return (
                    <div key={sym} className="flex justify-between gap-2">
                      <span className="text-v-type">{sym}</span>
                      <span className="truncate text-v-muted">{ins ? `${ins.tickSize} = ${fmt.money(ins.tickValue, 2)}/tick` : "not in instruments.yaml"}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </aside>
      </div>
    </>
  );
}
