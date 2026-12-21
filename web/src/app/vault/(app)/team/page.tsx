"use client";

import { useState } from "react";
import { api, useFetch, useTabTitle } from "@/lib/vault/client";
import type { MemberLite } from "@/lib/vault/types";
import { RoleChip } from "@/components/vault/parts";
import { useVault } from "@/components/vault/VaultContext";
import { Avatar, Btn, Chip, ErrorBox, Field, Input, Loading, PageHeader, Panel, Select } from "@/components/vault/ui";

type Invite = {
  id: number;
  code: string;
  role: string;
  note: string;
  max_uses: number;
  uses: number;
  expires_at: string | null;
  revoked: boolean;
  created_at: string;
  created_by_name: string | null;
};

export default function TeamPage() {
  useTabTitle("team.toml");
  const { me, isAdmin, fmt, toast, confirm, copy, lang } = useVault();
  const members = useFetch<{ members: MemberLite[] }>("members");
  const invites = useFetch<{ invites: Invite[] }>(isAdmin ? "invites" : null);
  const [form, setForm] = useState({ role: "member", max_uses: "1", expires_days: "7", note: "" });
  const [fresh, setFresh] = useState<Invite | null>(null);

  const link = (code: string) => `${typeof window !== "undefined" ? window.location.origin : ""}/vault/join?code=${code}`;

  const mint = async () => {
    try {
      const r = await api<{ invite: Invite }>("invites", { body: { ...form, max_uses: Number(form.max_uses), expires_days: Number(form.expires_days) } });
      setFresh(r.invite);
      invites.reload();
      setForm((f) => ({ ...f, note: "" }));
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    }
  };

  const status = (i: Invite) =>
    i.revoked ? ["revoked", "var(--v-err)"] : i.expires_at && new Date(i.expires_at) < new Date() ? ["expired", "var(--v-muted)"] : i.uses >= i.max_uses ? ["used", "var(--v-muted)"] : ["active", "var(--v-ok)"];

  const updateMember = async (id: number, body: Record<string, unknown>, msg: string) => {
    try {
      await api(`members/${id}`, { method: "PATCH", body });
      toast(msg);
      members.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    }
  };

  return (
    <>
      <PageHeader path={["team.toml"]} title="team.toml" sub="who has access to the vault" />
      <div className="grid gap-v xl:grid-cols-[minmax(0,1fr)_420px]">
        <Panel title={`[members] (${members.data?.members.length ?? "…"})`}>
          {members.error ? <ErrorBox error={members.error} /> : !members.data ? <Loading /> : (
            <div className="space-y-2">
              {members.data.members.map((m) => {
                const canManage = isAdmin && m.role !== "owner" && m.id !== me.id && (me.role === "owner" || m.role !== "admin");
                return (
                  <div key={m.id} className={`flex flex-wrap items-center gap-3 rounded-v border border-v-border bg-v-bg px-3 py-2 ${m.disabled ? "opacity-50" : ""}`}>
                    <Avatar name={m.display_name || m.username} color={m.avatar_color} size={32} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-semibold">{m.display_name || m.username}</span>
                        <span className="text-xs text-v-muted">@{m.username}</span>
                        <RoleChip role={m.role} />
                        {m.disabled && <Chip color="var(--v-err)">disabled</Chip>}
                        {m.id === me.id && <Chip color="var(--v-accent)">you</Chip>}
                      </div>
                      {m.bio && <div className="mt-0.5 text-xs text-v-muted">{lang.comment} {m.bio}</div>}
                      <div className="mt-0.5 text-[11px] text-v-cmt">
                        λ {m.strategy_count} owned · ⚗ {m.experiment_count} runs · ✎ {m.entry_count} entries · joined {fmt.date(m.created_at)}
                        {m.invited_by_name && ` · invited by @${m.invited_by_name}`} · seen {fmt.rel(m.last_seen_at)}
                      </div>
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-2">
                        <div className="w-28">
                          <Select
                            value={m.role}
                            onChange={(role) => updateMember(m.id, { role }, `@${m.username} is now ${role}`)}
                            options={(me.role === "owner" ? ["admin", "member", "viewer"] : ["member", "viewer"]).map((r) => ({ value: r, label: r }))}
                          />
                        </div>
                        <Btn
                          size="sm"
                          variant={m.disabled ? "default" : "danger"}
                          onClick={async () => {
                            if (!m.disabled && !(await confirm(`Disable @${m.username}? They're signed out immediately and can't log in.`))) return;
                            updateMember(m.id, { disabled: !m.disabled }, m.disabled ? "re-enabled" : "disabled");
                          }}
                        >
                          {m.disabled ? "enable" : "disable"}
                        </Btn>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <div className="mt-3 text-[11px] text-v-cmt">
            {lang.comment} roles: owner (everything) › admin (invites, members, workspace config, delete anything) › member (create & edit research) › viewer (read + comment)
          </div>
        </Panel>

        {isAdmin ? (
          <div className="space-y-4">
            <Panel title="mint invite">
              <div className="grid grid-cols-2 gap-2">
                <Field label="role">
                  <Select value={form.role} onChange={(v) => setForm({ ...form, role: v })} options={(me.role === "owner" ? ["member", "viewer", "admin"] : ["member", "viewer"])} />
                </Field>
                <Field label="max_uses" type="int">
                  <Input type="number" min={1} max={100} value={form.max_uses} onChange={(e) => setForm({ ...form, max_uses: e.target.value })} />
                </Field>
                <Field label="expires_in" type="days" hint="0 = never">
                  <Input type="number" min={0} value={form.expires_days} onChange={(e) => setForm({ ...form, expires_days: e.target.value })} />
                </Field>
                <Field label="note" type="str" hint="who is it for?">
                  <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="for alex" />
                </Field>
              </div>
              <div className="mt-3 flex justify-end"><Btn variant="primary" onClick={mint}>⚿ generate code</Btn></div>
              {fresh && (
                <div className="mt-3 space-y-2 rounded-v border border-v-ok/50 bg-v-ok/10 p-3 text-xs">
                  <div className="text-v-ok">✓ invite created — send this to your friend:</div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 break-all rounded-v bg-v-bg px-2 py-1 text-v-str">{fresh.code}</code>
                    <Btn size="sm" onClick={() => copy(fresh.code, "code copied")}>⧉</Btn>
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 break-all rounded-v bg-v-bg px-2 py-1 text-v-accent">{link(fresh.code)}</code>
                    <Btn size="sm" onClick={() => copy(link(fresh.code), "link copied")}>⧉</Btn>
                  </div>
                </div>
              )}
            </Panel>
            <Panel title={`[invites] (${invites.data?.invites.length ?? "…"})`}>
              {invites.error ? <ErrorBox error={invites.error} /> : !invites.data ? <Loading /> : invites.data.invites.length === 0 ? (
                <div className="text-xs text-v-cmt">{lang.comment} no invites yet</div>
              ) : (
                <div className="space-y-1.5">
                  {invites.data.invites.map((i) => {
                    const [label, color] = status(i);
                    return (
                      <div key={i.id} className="rounded-v border border-v-border bg-v-bg px-2 py-1.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <code className={label === "active" ? "text-v-str" : "text-v-muted line-through"}>{i.code}</code>
                          <Chip color={color}>{label}</Chip>
                          {label === "active" && (
                            <span className="ml-auto flex gap-1">
                              <Btn size="sm" variant="ghost" onClick={() => copy(link(i.code), "link copied")}>⧉ link</Btn>
                              <Btn size="sm" variant="danger" onClick={async () => {
                                if (!(await confirm(`Revoke ${i.code}?`))) return;
                                await api(`invites/${i.id}`, { method: "DELETE" });
                                invites.reload();
                              }}>revoke</Btn>
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-v-cmt">
                          {i.role} · {i.uses}/{i.max_uses} used · {i.expires_at ? `expires ${fmt.date(i.expires_at)}` : "no expiry"} · by {i.created_by_name ?? "?"} {fmt.rel(i.created_at)}
                          {i.note && ` · “${i.note}”`}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Panel>
          </div>
        ) : (
          <Panel title="invites">
            <div className="text-xs text-v-cmt">{lang.comment} only admins can mint invite codes — ask the vault owner.</div>
          </Panel>
        )}
      </div>
    </>
  );
}
