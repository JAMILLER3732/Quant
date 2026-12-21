"use client";

import Link from "next/link";
import { useState } from "react";
import { api, useFetch } from "@/lib/vault/client";
import { useVault } from "./VaultContext";
import { Btn, C, ErrorBox, Field, Input, Panel, Toggle } from "./ui";

type KeyRow = {
  id: number; name: string; prefix: string; created_at: string; last_used_at: string | null;
  revoked_at: string | null; member_id: number; member_name: string;
};

function CopyBlock({ text, label }: { text: string; label?: string }) {
  const { copy } = useVault();
  return (
    <div className="relative">
      {label && <div className="mb-1 text-[11px] text-v-cmt">{label}</div>}
      <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-v border border-v-border bg-v-bg2 p-2 pr-16 text-[11px] text-v-str">{text}</pre>
      <button
        className="v-tap absolute bottom-1.5 right-1.5 rounded-v border border-v-border bg-v-bg px-1.5 py-0.5 text-[10px] text-v-muted hover:border-v-accent hover:text-v-accent"
        onClick={() => copy(text)}
      >copy</button>
    </div>
  );
}

export default function ApiKeysPanel() {
  const { me, isAdmin, fmt, toast, confirm } = useVault();
  const [all, setAll] = useState(false);
  const keys = useFetch<{ keys: KeyRow[] }>(`keys${all ? "?all=1" : ""}`);
  const [name, setName] = useState("Claude");
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const origin = typeof window !== "undefined" ? window.location.origin : "https://your-vault";
  const shown = fresh ?? "vk_YOUR_KEY";
  const addCmd = `claude mcp add --transport http vault ${origin}/api/vault/mcp --header "Authorization: Bearer ${shown}"`;
  const curl = `curl -H "Authorization: Bearer ${shown}" "${origin}/api/vault/r/strategies"`;

  const create = async () => {
    setBusy(true);
    try {
      const r = await api<{ key: string }>("keys", { body: { name } });
      setFresh(r.key);
      keys.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Panel title="connect Claude (or any AI / script) to the vault">
        <div className="space-y-3 text-xs leading-relaxed">
          <p>
            An API key lets <b>your own</b> Claude read the vault and upload backtests, strategies, notes and market data for you — no password or Claude login is shared.
            The key acts as you ({me.role}), everything it writes is credited to you and shows &ldquo;via <i>key name</i>&rdquo; in the activity log, and you can revoke it any time.
          </p>
          <ol className="list-decimal space-y-1 pl-5 text-v-muted">
            <li>Create a key below (it&apos;s shown only once).</li>
            <li>In a terminal, run the command it gives you. That&apos;s the only setup.</li>
            <li>Ask Claude, e.g. <span className="text-v-str">&ldquo;upload this backtest to the vault under my ORB strategy&rdquo;</span> or <span className="text-v-str">&ldquo;get ES 1m bars from the vault for 2024 and test my idea&rdquo;</span>.</li>
          </ol>
          <p className="text-v-cmt">Full manual for people and AIs: <Link className="text-v-accent underline" href="/vault/docs">Docs</Link> · plain text for any AI: <span className="text-v-str">{origin}/api/vault/docs</span></p>
        </div>
      </Panel>

      <Panel title="new key">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="name" type="str" className="w-64 max-w-full"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Claude on my laptop" /></Field>
          <Btn variant="primary" disabled={busy} onClick={create}>{busy ? "creating…" : "create key"}</Btn>
        </div>
        {fresh && (
          <div className="mt-3 space-y-3 rounded-v border border-v-warn/60 p-3">
            <div className="text-xs text-v-warn">Copy this key now — it won&apos;t be shown again. Treat it like a password.</div>
            <CopyBlock text={fresh} label="your key" />
          </div>
        )}
        <div className="mt-4 space-y-3">
          <CopyBlock label="1 · Claude Code — paste in a terminal once" text={addCmd} />
          <CopyBlock label="Claude Desktop / other MCP clients" text={`URL: ${origin}/api/vault/mcp\nHeader: Authorization: Bearer ${shown}`} />
          <CopyBlock label="REST (Python, curl, any language)" text={curl} />
        </div>
      </Panel>

      <Panel
        title={all ? "all keys (admin)" : "your keys"}
        actions={isAdmin && <Toggle checked={all} onChange={setAll} label="show everyone's" />}
      >
        {keys.error ? <ErrorBox error={keys.error} /> : !keys.data ? <C>loading…</C> : !keys.data.keys.length ? <C>{"// no keys yet"}</C> : (
          <div className="overflow-x-auto"><table className="v-nowrap w-full text-xs">
            <thead className="text-left text-v-muted">
              <tr><th className="py-1">name</th>{all && <th>member</th>}<th>key</th><th>created</th><th>last used</th><th /></tr>
            </thead>
            <tbody>
              {keys.data.keys.map((k) => (
                <tr key={k.id} className={`border-t border-v-border/40 ${k.revoked_at ? "opacity-50" : ""}`}>
                  <td className="py-1">{k.name}</td>
                  {all && <td>{k.member_name}</td>}
                  <td className="text-v-cmt">{k.prefix}…</td>
                  <td>{fmt.date(k.created_at)}</td>
                  <td>{k.last_used_at ? fmt.date(k.last_used_at) : <C>never</C>}</td>
                  <td className="text-right">
                    {k.revoked_at ? <span className="text-v-err">revoked</span> : (k.member_id === me.id || isAdmin) && (
                      <Btn size="sm" variant="danger" onClick={async () => {
                        if (!(await confirm(`Revoke key "${k.name}"? Anything using it stops working immediately.`))) return;
                        await api(`keys/${k.id}`, { method: "DELETE" });
                        keys.reload();
                        toast("revoked");
                      }}>revoke</Btn>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </Panel>
    </div>
  );
}
