"use client";

import Link from "next/link";
import { useState } from "react";
import { kindById, stageById, verdictById } from "@/lib/vault/config";
import { useFetch, useTabTitle } from "@/lib/vault/client";
import { REFERENCE, SECTIONS } from "@/lib/vault/library";
import type { Activity, Entry, Experiment, LibraryItem, Strategy } from "@/lib/vault/types";
import { useVault } from "@/components/vault/VaultContext";
import { Bars } from "@/components/vault/Charts";
import Markdown from "@/components/vault/Markdown";
import { ActivityList, formatMetric, metricTone } from "@/components/vault/parts";
import { CodeLines, Cmt, ErrorBox, K, Loading, N, P, Panel, S, Select, Stat, StageBadge, VerdictBadge, F } from "@/components/vault/ui";

type Stats = {
  counts: Record<string, number>;
  stages: { stage: string; n: number }[];
  verdicts: { verdict: string; n: number }[];
  kinds: { kind: string; n: number }[];
};

export default function Dashboard() {
  useTabTitle("README.md");
  const { me, config, prefs, lang, fmt } = useVault();
  const stats = useFetch<Stats>("stats");
  const activity = useFetch<{ activity: Activity[] }>("activity?limit=25");
  const entries = useFetch<{ items: Entry[] }>("r/entries?limit=8");
  const exps = useFetch<{ items: Experiment[] }>("r/experiments?limit=500");
  const strategies = useFetch<{ items: Strategy[] }>("r/strategies?limit=500");
  const library = useFetch<{ items: LibraryItem[] }>("r/library?limit=1000");
  const [lbMetric, setLbMetric] = useState("sharpe");

  const hour = new Date().getHours();
  const greet = hour < 5 ? "burning the midnight oil" : hour < 12 ? "good morning" : hour < 18 ? "good afternoon" : "good evening";
  const name = me.display_name || me.username;
  const c = stats.data?.counts;

  const widgets: Record<string, React.ReactNode> = {
    motd: config.motd ? (
      <Panel file="MOTD" key="motd">
        <Markdown>{config.motd}</Markdown>
      </Panel>
    ) : null,
    stats: (
      <div key="stats" className="grid grid-cols-2 gap-v sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="strategies" value={c?.strategies ?? "…"} />
        <Stat label="experiments" value={c?.experiments ?? "…"} />
        <Stat label="journal entries" value={c?.entries ?? "…"} />
        <Stat label="datasets" value={c?.datasets ?? "…"} />
        <Stat label="comments" value={c?.comments ?? "…"} />
        <Stat label="members" value={c?.members ?? "…"} tone="accent" />
      </div>
    ),
    library: (
      <Panel key="library" title="methodology, notes & math" actions={<Link href="/vault/methodology" className="text-v-accent hover:underline">open →</Link>}>
        <div className="grid gap-2.5 sm:grid-cols-3">
          {SECTIONS.map((s) => {
            const own = library.data?.items.filter((x) => x.section === s.id).length ?? 0;
            const total = own + REFERENCE.filter((c) => c.section === s.id).length;
            return (
              <Link key={s.id} href={`/vault/methodology?tab=${s.id}`} className="vs-tile hover:border-v-accent">
                <span className="w-5 text-center text-lg text-v-accent">{s.icon}</span>
                <span className="min-w-0">
                  <b className="block text-sm">{s.tab} <span className="font-normal text-v-cmt">{library.data ? total : ""}</span></b>
                  <span className="text-xs text-v-muted">{s.blurb}</span>
                </span>
              </Link>
            );
          })}
        </div>
      </Panel>
    ),
    pipeline: (
      <Panel key="pipeline" title="pipeline funnel" actions={<Link href="/vault/pipeline" className="v-tap text-v-accent hover:underline">open board →</Link>}>
        {stats.data ? (
          <Bars
            rows={config.stages.map((s) => ({
              label: <span style={{ color: s.color }}>{s.label}</span>,
              value: stats.data!.stages.find((x) => x.stage === s.id)?.n ?? 0,
              color: s.color,
            }))}
          />
        ) : (
          <Loading />
        )}
      </Panel>
    ),
    verdicts: (
      <Panel key="verdicts" title="experiment verdicts">
        {stats.data ? (
          stats.data.verdicts.length ? (
            <Bars rows={stats.data.verdicts.map((v) => ({ label: verdictById(config, v.verdict).label, value: v.n, color: verdictById(config, v.verdict).color }))} />
          ) : (
            <div className="text-xs text-v-cmt">{lang.comment} no experiments logged yet</div>
          )
        ) : (
          <Loading />
        )}
      </Panel>
    ),
    leaderboard: (
      <Panel
        key="leaderboard"
        title="leaderboard"
        actions={
          <div className="w-40">
            <Select value={lbMetric} onChange={setLbMetric} options={config.metrics.map((m) => ({ value: m.key, label: m.label }))} />
          </div>
        }
      >
        {exps.data ? (
          (() => {
            const def = config.metrics.find((m) => m.key === lbMetric);
            const rows = exps.data.items
              .filter((e) => typeof e.metrics?.[lbMetric] === "number")
              .sort((a, b) => ((def?.higherIsBetter ?? true) ? Number(b.metrics[lbMetric]) - Number(a.metrics[lbMetric]) : Number(a.metrics[lbMetric]) - Number(b.metrics[lbMetric])))
              .slice(0, 8);
            if (!rows.length) return <div className="text-xs text-v-cmt">{lang.comment} no experiments report {lbMetric} yet</div>;
            return (
              <table className="w-full text-xs">
                <tbody>
                  {rows.map((e, i) => (
                    <tr key={e.id} className="border-b border-v-border/50 last:border-0">
                      <td className="py-row pr-2 text-v-muted tabular-nums">{i + 1}.</td>
                      <td className="py-row pr-2 max-w-0 w-full truncate">
                        <Link href={`/vault/experiments/${e.id}`} className="hover:text-v-accent">{e.title}</Link>
                        <span className="text-v-cmt"> · {e.strategy_name ?? "—"}</span>
                      </td>
                      <td className="py-row pr-2"><VerdictBadge verdict={e.verdict} /></td>
                      <td className={`py-row text-right tabular-nums ${metricTone(def, e.metrics[lbMetric]) ?? "text-v-num"}`}>{formatMetric(fmt, def, e.metrics[lbMetric])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          })()
        ) : (
          <Loading />
        )}
      </Panel>
    ),
    "recent-entries": (
      <Panel key="recent-entries" title="recent journal" actions={<Link href="/vault/journal/new" className="v-tap text-v-accent hover:underline">+ new</Link>}>
        {entries.data ? (
          entries.data.items.length ? (
            <div className="space-y-1 text-xs">
              {entries.data.items.map((e) => {
                const k = kindById(config, e.kind);
                return (
                  <Link key={e.id} href={`/vault/journal/${e.id}`} className="v-line flex items-center gap-2 truncate hover:text-v-accent">
                    <span style={{ color: k.color }}>{k.icon}</span>
                    <span className="truncate">{e.title}</span>
                    <span className="ml-auto shrink-0 text-v-cmt">{e.author} · {fmt.rel(e.created_at)}</span>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-v-cmt">{lang.comment} journal is empty — <Link className="underline" href="/vault/journal/new">write the first entry</Link></div>
          )
        ) : (
          <Loading />
        )}
      </Panel>
    ),
    pinned: (
      <Panel key="pinned" title="pinned">
        {strategies.data && entries.data ? (
          (() => {
            const ps = strategies.data.items.filter((s) => s.pinned);
            const pe = entries.data.items.filter((e) => e.pinned);
            if (!ps.length && !pe.length) return <div className="text-xs text-v-cmt">{lang.comment} pin strategies or entries to keep them here</div>;
            return (
              <div className="space-y-1 text-xs">
                {ps.map((s) => (
                  <Link key={`s${s.id}`} href={`/vault/strategies/${s.slug}`} className="v-line flex min-w-0 items-center gap-2 hover:text-v-accent">
                    ★ <span className="truncate">{s.name}</span> <span className="ml-auto shrink-0"><StageBadge stage={s.stage} /></span>
                  </Link>
                ))}
                {pe.map((e) => (
                  <Link key={`e${e.id}`} href={`/vault/journal/${e.id}`} className="v-line flex min-w-0 items-center gap-2 hover:text-v-accent">
                    ★ <span className="truncate">{e.title}</span>
                  </Link>
                ))}
              </div>
            );
          })()
        ) : (
          <Loading />
        )}
      </Panel>
    ),
    activity: (
      <Panel key="activity" title="git log --oneline" actions={<Link href="/vault/activity" className="v-tap text-v-accent hover:underline">all →</Link>}>
        {activity.data ? <ActivityList items={activity.data.activity} /> : <Loading />}
      </Panel>
    ),
  };

  const active = prefs.dashboardWidgets.filter((w) => w.visible && widgets[w.id]);
  const full = new Set(["motd", "stats", "library", "activity"]);

  const failed = stats.error ?? exps.error ?? strategies.error ?? entries.error ?? activity.error;
  return (
    <div className="space-y-5">
      {failed && <ErrorBox error={failed} />}
      <Panel file="README.md" bodyClass="py-3">
        <CodeLines
          lines={[
            <Cmt key="1">{config.name} — {config.tagline}</Cmt>,
            <span key="2">{lang.importLine("Pipeline")}</span>,
            "",
            <span key="4"><F>whoami</F>() <P>→</P> <S>{lang.str(`${name} (${me.role})`)}</S></span>,
            <span key="5"><K>print</K>(<S>{lang.str(`${greet}, ${name}`)}</S>)</span>,
            <span key="6">
              <span className="text-v-accent">active_strategies</span>
              <P>{lang.assign}</P>
              <N>{strategies.data ? strategies.data.items.filter((s) => s.status === "active" && s.stage !== "retired").length : "…"}</N>
              {"  "}
              <Cmt>
                {stats.data ? config.stages.filter((s) => stats.data!.stages.some((x) => x.stage === s.id)).map((s) => `${s.label.toLowerCase()}: ${stats.data!.stages.find((x) => x.stage === s.id)?.n}`).join(", ") : "…"}
              </Cmt>
            </span>,
            <span key="7">
              <span className="text-v-accent">live</span>
              <P>{lang.assign}</P>[
              {(strategies.data?.items ?? []).filter((s) => stageById(config, s.stage).id === "live").map((s, i) => (
                <span key={s.id}>
                  {i > 0 && ", "}
                  <Link href={`/vault/strategies/${s.slug}`} className="hover:underline"><S>{lang.str(s.name)}</S></Link>
                </span>
              ))}
              ]
            </span>,
          ]}
        />
      </Panel>
      <div className="grid grid-cols-1 gap-v lg:grid-cols-2">
        {active.map((w) => (
          <div key={w.id} className={full.has(w.id) ? "min-w-0 lg:col-span-2" : "min-w-0"}>
            {widgets[w.id]}
          </div>
        ))}
      </div>
      <div className="text-[11px] text-v-cmt">
        {lang.comment} customize which panels appear (and their order) in <Link href="/vault/settings" className="underline">settings.json → dashboard</Link>
      </div>
    </div>
  );
}
