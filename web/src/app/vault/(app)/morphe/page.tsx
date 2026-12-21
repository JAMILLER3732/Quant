"use client";

import { Fragment, useEffect, useState } from "react";
import { api, useFetch, useTabTitle } from "@/lib/vault/client";
import { useVault } from "@/components/vault/VaultContext";
import { fmtBytes } from "@/components/vault/DatasetData";
import { Btn, Empty, ErrorBox, Loading, PageHeader, Panel, Stat } from "@/components/vault/ui";

type Stream = { stream: string; rows: number; bytes: number; last_t: string | null };
type Day = { day: string; rows: number; bytes: number; first_t: string | null; last_t: string | null; streams: Stream[] };
type Summary = {
  days: Day[];
  last_seen: string | null;
  info: { last_result?: { stored: number; refused: number; reason?: string }; pending?: number };
  keep_days: number;
  max_bytes: number;
  log_bytes: number;
  preview: boolean;
  bypass_ready: boolean;
};

// Private to the workspace owner: the Morphe tab's data, sent by the browser extension.
export default function MorphePage() {
  useTabTitle("morphe.log");
  const { me, fmt, toast, confirm } = useVault();
  const isOwner = me.role === "owner";
  const { data, error, reload } = useFetch<Summary>(isOwner ? "morphe" : null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isOwner) return;
    const id = setInterval(() => {
      setNow(Date.now());
      reload();
    }, 15_000);
    return () => clearInterval(id);
  }, [isOwner, reload]);

  if (!isOwner)
    return (
      <>
        <PageHeader path={["morphe.log"]} title="Morphe log" />
        <ErrorBox error="This page is only for the workspace owner." />
      </>
    );

  const live = !!data?.last_seen && now - new Date(data.last_seen).getTime() < 90_000;
  const refused = data?.info.last_result?.refused ? data.info.last_result.reason : null;

  async function downloadExtension() {
    const ok = await confirm(
      "Download the logger extension? This makes a new private key for it and switches off the key in any copy you downloaded before, so install the new copy after this."
    );
    if (!ok) return;
    setBusy(true);
    try {
      const res = await fetch("/api/vault/morphe/extension", { method: "POST" });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || `HTTP ${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "morphe-logger.zip";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast("Extension downloaded. Unzip it, then load it in Chrome (steps below).", "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    } finally {
      setBusy(false);
    }
  }

  async function deleteDay(day: string) {
    if (!(await confirm(`Delete everything logged on ${day}? This can't be undone. Download it first if you want to keep it.`, true))) return;
    try {
      await api(`morphe?day=${day}`, { method: "DELETE" });
      toast(`Deleted ${day}.`, "ok");
      reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    }
  }

  return (
    <>
      <PageHeader
        path={["morphe.log"]}
        title="Morphe log"
        sub="Only you can see this page. It saves what your own Morphe tab receives, while that tab is open."
        actions={
          <Btn variant="primary" onClick={downloadExtension} disabled={busy}>
            {busy ? "Preparing…" : "Download extension"}
          </Btn>
        }
      />

      {error && <ErrorBox error={error} />}
      {!data && !error && <Loading what="morphe.status" />}

      {data && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Morphe tab" value={live ? "logging" : "not open"} tone={live ? "ok" : "warn"} />
            <Stat label="Last check-in" value={data.last_seen ? fmt.rel(data.last_seen) : "never"} />
            <Stat label="Stored" value={`${fmtBytes(data.log_bytes)} / ${fmtBytes(data.max_bytes)}`} tone={data.log_bytes > data.max_bytes * 0.85 ? "warn" : undefined} />
            <Stat label="Days kept" value={data.keep_days} />
          </div>

          {data.preview && !live && (
            <div className="mb-4 rounded border border-v-warn/50 bg-v-warn/10 p-3 text-xs leading-relaxed">
              <b>This is a Vercel preview address.</b> Vercel puts its own login in front of previews, and that login can stop
              the extension before its data reaches this page.{" "}
              {data.bypass_ready ? (
                <>This project has the bypass secret set up, so download the extension again and reload the Morphe tab.</>
              ) : (
                <>
                  To let it through: in Vercel, open this project&apos;s <b>Settings → Deployment Protection</b>, turn on{" "}
                  <b>Protection Bypass for Automation</b>, redeploy, then download the extension again. Or use the live site
                  once this version is published there, where Vercel&apos;s login doesn&apos;t apply.
                </>
              )}
            </div>
          )}

          {refused && (
            <div className="mb-4">
              <ErrorBox error={refused} />
            </div>
          )}

          <Panel title="Days" file="data/" className="mb-4">
            {data.days.length === 0 ? (
              <Empty cmd="ls data/">Nothing logged yet. Install the extension and open your Morphe tab.</Empty>
            ) : (
              <div className="overflow-x-auto"><table className="v-nowrap w-full text-xs">
                <thead className="text-v-muted">
                  <tr className="text-left">
                    <th className="py-1 font-normal">day (New York)</th>
                    <th className="py-1 font-normal">streams</th>
                    <th className="py-1 font-normal text-right">snapshots</th>
                    <th className="py-1 font-normal text-right">size</th>
                    <th className="py-1 font-normal">last</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.days.map((d) => (
                    <Fragment key={d.day}>
                      <tr className="border-t border-v-border">
                        <td className="py-1.5">
                          <button className="text-v-fn hover:underline" onClick={() => setOpen(open === d.day ? null : d.day)}>
                            {open === d.day ? "▾" : "▸"} {d.day}
                          </button>
                        </td>
                        <td className="py-1.5 tabular-nums">{d.streams.length}</td>
                        <td className="py-1.5 text-right tabular-nums">{fmt.num(d.rows, 0)}</td>
                        <td className="py-1.5 text-right tabular-nums">{fmtBytes(d.bytes)}</td>
                        <td className="py-1.5 text-v-muted">{d.last_t ? fmt.datetime(d.last_t) : ""}</td>
                        <td className="py-1.5 text-right whitespace-nowrap">
                          <Btn size="sm" onClick={() => window.location.assign(`/api/vault/morphe/download?day=${d.day}`)}>
                            download day
                          </Btn>{" "}
                          <Btn size="sm" variant="danger" onClick={() => deleteDay(d.day)}>
                            delete
                          </Btn>
                        </td>
                      </tr>
                      {open === d.day &&
                        d.streams.map((s) => (
                          <tr key={s.stream} className="text-v-muted">
                            <td className="py-0.5 pl-5 text-v-type">{s.stream}</td>
                            <td />
                            <td className="py-0.5 text-right tabular-nums">{fmt.num(s.rows, 0)}</td>
                            <td className="py-0.5 text-right tabular-nums">{fmtBytes(s.bytes)}</td>
                            <td className="py-0.5">{s.last_t ? fmt.datetime(s.last_t) : ""}</td>
                            <td className="py-0.5 text-right">
                              <a className="hover:text-v-fg hover:underline" href={`/api/vault/morphe/download?day=${d.day}&stream=${s.stream}`}>
                                {s.stream}.jsonl.gz
                              </a>
                            </td>
                          </tr>
                        ))}
                    </Fragment>
                  ))}
                </tbody>
              </table></div>
            )}
          </Panel>

          <Panel title="Setup" file="README.md">
            <ol className="list-decimal space-y-1.5 pl-5 text-xs">
              <li>Click <b>Download extension</b> above and unzip the file.</li>
              <li>
                In Chrome, open <code>chrome://extensions</code>, switch on <b>Developer mode</b>, click <b>Load unpacked</b> and pick the
                unzipped <code>morphe-logger</code> folder. If the old PC version is installed, remove it first.
              </li>
              <li>Open or reload your Morphe tab. Within a minute this page shows <b>logging</b>.</li>
              <li>
                Logging stops when you close the Morphe tab and starts again when you open it. Days older than {data.keep_days} are removed
                automatically, and the oldest day goes first if the log reaches {fmtBytes(data.max_bytes)}, so download days you want to keep.
                Downloads are the same <code>.jsonl.gz</code> files the PC logger wrote.
              </li>
            </ol>
          </Panel>
        </>
      )}
    </>
  );
}
