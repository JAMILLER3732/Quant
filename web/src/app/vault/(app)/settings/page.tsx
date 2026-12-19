"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, useTabTitle } from "@/lib/vault/client";
import { caseName, fileName, LANGS, pascal } from "@/lib/vault/lang";
import { DASHBOARD_WIDGETS, DEFAULT_PREFS, type Prefs } from "@/lib/vault/prefs";
import { COLOR_KEYS, FONTS, THEMES, themeById } from "@/lib/vault/themes";
import ApiKeysPanel from "@/components/vault/ApiKeysPanel";
import { LivePreview } from "@/components/vault/CodeView";
import { useVault } from "@/components/vault/VaultContext";
import { Btn, Field, Input, K, PageHeader, Panel, Select, T, TabBar, Textarea, Toggle } from "@/components/vault/ui";

// "editor.lineNumbers" -> "Line numbers"
function humanize(label: string) {
  const last = label.split(".").pop() ?? label;
  const w = last.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ").toLowerCase();
  return w.charAt(0).toUpperCase() + w.slice(1);
}

function Row({ label, desc, children }: { label: string; desc?: string; children: React.ReactNode }) {
  const { prefs } = useVault();
  return (
    <div className="grid items-center gap-2 border-b border-v-border/40 py-2 sm:grid-cols-[16rem_1fr]">
      <div>
        {prefs.plainMode ? (
          <div className="text-xs">
            <span className="font-semibold text-v-fg">{humanize(label)}</span> <span className="text-[10px] text-v-cmt opacity-70">&quot;{label}&quot;</span>
          </div>
        ) : (
          <div className="text-xs text-v-accent">&quot;{label}&quot;</div>
        )}
        {desc && <div className="text-[11px] text-v-cmt">{desc}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

type TabId = "appearance" | "editor" | "layout" | "dashboard" | "formats" | "profile" | "security" | "keys" | "json";

export default function SettingsPage() {
  useTabTitle("settings.json");
  const v = useVault();
  const { prefs, setPrefs, colors, me, setMe, toast, confirm, config } = v;
  const router = useRouter();
  const [tab, setTab] = useState<TabId>("appearance");
  const [demo, setDemo] = useState("Buy when price breaks above the opening range high, stop at 10 ticks\nBe flat by 3:55pm");
  const [json, setJson] = useState("");
  const [jsonErr, setJsonErr] = useState<string | null>(null);
  const [profile, setProfile] = useState({ display_name: me.display_name, bio: me.bio, avatar_color: me.avatar_color });
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });

  const theme = themeById(prefs.theme);

  return (
    <>
      <PageHeader path={["settings.json"]} title="settings.json" sub="personal preferences — saved to your account, applied instantly" actions={
        <Btn size="sm" variant="danger" onClick={async () => { if (await confirm("Reset ALL personal settings to defaults?")) setPrefs(DEFAULT_PREFS); }}>reset to defaults</Btn>
      } />
      <TabBar<TabId>
        value={tab}
        onChange={(t) => { setTab(t); if (t === "json") { setJson(JSON.stringify(prefs, null, 2)); setJsonErr(null); } }}
        tabs={[
          { id: "appearance", label: "appearance" },
          { id: "editor", label: "language & editor" },
          { id: "layout", label: "layout" },
          { id: "dashboard", label: "dashboard" },
          { id: "formats", label: "formats" },
          { id: "profile", label: "profile" },
          { id: "security", label: "security" },
          { id: "keys", label: "API keys & Claude" },
          { id: "json", label: "{ } raw json" },
        ]}
      />
      <div className="mt-4">
        {tab === "appearance" && (
          <div className="space-y-4">
            <Panel title="workbench.style">
              <Row label="workbench.style" desc={prefs.layout === "session" ? "Cards, sidebar and phone tab bar" : "Original code-editor layout"}>
                <div className="flex flex-wrap gap-2">
                  {([["session", "Session (new)"], ["editor", "Classic editor"]] as const).map(([id, label]) => (
                    <Btn key={id} size="sm" variant={prefs.layout === id ? "primary" : "default"} onClick={() => setPrefs({ layout: id })}>
                      {label}
                    </Btn>
                  ))}
                </div>
              </Row>
            </Panel>
            <Panel title="workbench.colorTheme">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {THEMES.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setPrefs({ theme: t.id, colorOverrides: {} })}
                    className="overflow-hidden rounded-v border text-left text-[11px]"
                    style={{ borderColor: prefs.theme === t.id ? "var(--v-accent)" : "var(--v-border)", boxShadow: prefs.theme === t.id ? "0 0 0 1px var(--v-accent)" : undefined }}
                  >
                    <div className="px-2 py-1.5" style={{ background: t.colors.bg, color: t.colors.fg }}>
                      <div><span style={{ color: t.colors.kw }}>def</span> <span style={{ color: t.colors.fn }}>edge</span>(<span style={{ color: t.colors.type }}>bar</span>):</div>
                      <div>  <span style={{ color: t.colors.cmt }}># {t.dark ? "dark" : "light"}</span></div>
                      <div>  <span style={{ color: t.colors.kw }}>return</span> <span style={{ color: t.colors.num }}>1.42</span> <span style={{ color: t.colors.str }}>&quot;sharpe&quot;</span></div>
                    </div>
                    <div className="flex items-center justify-between px-2 py-1" style={{ background: t.colors.bg2, color: t.colors.muted }}>
                      {t.label} {prefs.theme === t.id && <span style={{ color: t.colors.accent }}>●</span>}
                    </div>
                  </button>
                ))}
              </div>
            </Panel>
            <Panel title={`workbench.colorCustomizations — "${theme.label}"`} actions={Object.keys(prefs.colorOverrides).length > 0 && <Btn size="sm" onClick={() => setPrefs({ colorOverrides: {} })}>reset overrides</Btn>}>
              <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                {COLOR_KEYS.map(({ key, label }) => (
                  <div key={key} className="flex items-center gap-2 text-xs">
                    <input type="color" value={colors[key]} onChange={(e) => setPrefs({ colorOverrides: { ...prefs.colorOverrides, [key]: e.target.value } })} />
                    <span className={prefs.colorOverrides[key] ? "text-v-warn" : "text-v-muted"}>{label}</span>
                    <span className="ml-auto text-v-cmt">{colors[key]}</span>
                  </div>
                ))}
              </div>
            </Panel>
            <Panel title="editor.font">
              <Row label="editor.fontFamily">
                <div className="flex flex-wrap gap-1">
                  {FONTS.map((f) => (
                    <button key={f.id} onClick={() => setPrefs({ font: f.id })} className={`rounded-v border px-2 py-1 text-xs ${prefs.font === f.id ? "border-v-accent text-v-accent" : "border-v-border text-v-muted"}`} style={{ fontFamily: f.cssVar ? `var(${f.cssVar})` : "monospace" }}>
                      {f.label} <span className="opacity-60">=&gt; != 0x1f</span>
                    </button>
                  ))}
                </div>
              </Row>
              <Row label="editor.fontSize" desc={`${prefs.fontSize}px`}>
                <input type="range" min={10} max={20} value={prefs.fontSize} onChange={(e) => setPrefs({ fontSize: Number(e.target.value) })} className="w-full" style={{ accentColor: "var(--v-accent)" }} />
              </Row>
              <Row label="editor.lineHeight" desc={String(prefs.lineHeight)}>
                <input type="range" min={1.2} max={2} step={0.05} value={prefs.lineHeight} onChange={(e) => setPrefs({ lineHeight: Number(e.target.value) })} className="w-full" style={{ accentColor: "var(--v-accent)" }} />
              </Row>
              <Row label="editor.fontLigatures"><Toggle checked={prefs.ligatures} onChange={(x) => setPrefs({ ligatures: x })} label={String(prefs.ligatures)} /></Row>
            </Panel>
            <Panel title="workbench.look">
              <Row label="workbench.density">
                <div className="flex gap-1">{(["compact", "cozy", "comfortable"] as const).map((d) => <Btn key={d} size="sm" variant={prefs.density === d ? "primary" : "default"} onClick={() => setPrefs({ density: d })}>{d}</Btn>)}</div>
              </Row>
              <Row label="workbench.cornerRadius" desc={`${prefs.radius}px`}>
                <input type="range" min={0} max={12} value={prefs.radius} onChange={(e) => setPrefs({ radius: Number(e.target.value) })} className="w-full" style={{ accentColor: "var(--v-accent)" }} />
              </Row>
              <Row label="terminal.cursorBlinking"><Toggle checked={prefs.cursorBlink} onChange={(x) => setPrefs({ cursorBlink: x })} label={String(prefs.cursorBlink)} /></Row>
              <Row label="retro.crtScanlines" desc="old-school CRT overlay"><Toggle checked={prefs.scanlines} onChange={(x) => setPrefs({ scanlines: x })} label={String(prefs.scanlines)} /></Row>
              <Row label="retro.phosphorGlow" desc="text glow — try with Matrix or Amber"><Toggle checked={prefs.glow} onChange={(x) => setPrefs({ glow: x })} label={String(prefs.glow)} /></Row>
              <Row label="workbench.animations"><Toggle checked={prefs.animations} onChange={(x) => setPrefs({ animations: x })} label={String(prefs.animations)} /></Row>
            </Panel>
          </div>
        )}

        {tab === "editor" && (
          <div className="space-y-4">
            <Panel title="Plain English — write normally, see it as code">
              <Row label="vault.plainEnglish" desc="labels, buttons and hints in everyday words; the code look stays as decoration">
                <Toggle checked={prefs.plainMode} onChange={(x) => setPrefs({ plainMode: x })} label={prefs.plainMode ? "on" : "off (full code jargon)"} />
              </Row>
              <Row label="rules.display" desc="how rules you typed are shown on a strategy page (you can flip it there too)">
                <div className="flex gap-1">
                  <Btn size="sm" variant={prefs.rulesView === "code" ? "primary" : "default"} onClick={() => setPrefs({ rulesView: "code" })}>{"</>"} converted to code</Btn>
                  <Btn size="sm" variant={prefs.rulesView === "text" ? "primary" : "default"} onClick={() => setPrefs({ rulesView: "text" })}>¶ as I wrote it</Btn>
                </div>
              </Row>
              <div className="pt-3">
                <div className="mb-1 text-[11px] text-v-muted">Try it — type a rule:</div>
                <Textarea rows={2} value={demo} onChange={(e) => setDemo(e.target.value)} />
                <LivePreview text={demo} />
              </div>
            </Panel>
            <Panel title="vault.languageMode — how records are rendered as source code">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {LANGS.map((l) => (
                  <button key={l.id} onClick={() => setPrefs({ lang: l.id })} className={`rounded-v border p-2 text-left text-xs ${prefs.lang === l.id ? "border-v-accent" : "border-v-border hover:border-v-muted"}`}>
                    <div className="mb-1 flex justify-between"><span className="font-semibold">{l.label}</span><span className="text-v-muted">.{l.ext}</span></div>
                    <div className="text-v-cmt">{l.comment} es_orb_breakout</div>
                    <div><K>{l.kwDecl}</K> <T>{l.id === "pine" || l.id === "r" ? `"EsOrbBreakout"` : "EsOrbBreakout"}</T>{/^[(),]/.test(l.typeDecl) ? "" : " "}<span className="text-v-type">{l.typeDecl}</span> {l.open}</div>
                  </button>
                ))}
              </div>
            </Panel>
            <Panel title="files">
              <Row label="files.namingConvention" desc={`→ ${fileName("ES Opening Range Breakout", LANGS.find((l) => l.id === prefs.lang)!, prefs.naming)}`}>
                <div className="flex flex-wrap gap-1">
                  {(["snake", "kebab", "camel", "pascal"] as const).map((n) => <Btn key={n} size="sm" variant={prefs.naming === n ? "primary" : "default"} onClick={() => setPrefs({ naming: n })}>{caseName("naming convention", n)}</Btn>)}
                </div>
              </Row>
              <Row label="editor.lineNumbers"><Toggle checked={prefs.showLineNumbers} onChange={(x) => setPrefs({ showLineNumbers: x })} label={prefs.showLineNumbers ? "on" : "off"} /></Row>
              <Row label="editor.wordWrap" desc="line-number gutter in the markdown editor shows only with wrap off"><Toggle checked={prefs.editorWrap} onChange={(x) => setPrefs({ editorWrap: x })} label={prefs.editorWrap ? "on" : "off"} /></Row>
              <Row label="markdown.defaultView">
                <div className="flex gap-1">{(["write", "split", "preview"] as const).map((m) => <Btn key={m} size="sm" variant={prefs.editorMode === m ? "primary" : "default"} onClick={() => setPrefs({ editorMode: m })}>{m}</Btn>)}</div>
              </Row>
              <Row label="files.autoSaveDrafts" desc="keeps unsaved editor text in this browser"><Toggle checked={prefs.autosaveDrafts} onChange={(x) => setPrefs({ autosaveDrafts: x })} label={String(prefs.autosaveDrafts)} /></Row>
              <Row label="vim.navigation" desc="j/k to move between rows in lists"><Toggle checked={prefs.vimNav} onChange={(x) => setPrefs({ vimNav: x })} label={String(prefs.vimNav)} /></Row>
              <Row label="journal.defaultKind">
                <Select value={prefs.defaultEntryKind} onChange={(x) => setPrefs({ defaultEntryKind: x })} options={config.entryKinds.map((k) => ({ value: k.id, label: `${k.icon} ${k.label}` }))} />
              </Row>
              <Row label="preview">
                <div className="text-xs"><K>{LANGS.find((l) => l.id === prefs.lang)!.kwDecl}</K> <T>{pascal("ES Opening Range Breakout")}</T></div>
              </Row>
            </Panel>
          </div>
        )}

        {tab === "layout" && (
          <Panel title="workbench.layout">
            <Row label="workbench.sideBar.visible" desc="⌘B"><Toggle checked={prefs.showSidebar} onChange={(x) => setPrefs({ showSidebar: x })} label={String(prefs.showSidebar)} /></Row>
            <Row label="workbench.sideBar.width" desc={`${prefs.sidebarWidth}px`}>
              <input type="range" min={180} max={420} value={prefs.sidebarWidth} onChange={(e) => setPrefs({ sidebarWidth: Number(e.target.value) })} className="w-full" style={{ accentColor: "var(--v-accent)" }} />
            </Row>
            <Row label="workbench.editor.showTabs"><Toggle checked={prefs.showTabs} onChange={(x) => setPrefs({ showTabs: x })} label={String(prefs.showTabs)} /></Row>
            <Row label="breadcrumbs.enabled"><Toggle checked={prefs.showBreadcrumbs} onChange={(x) => setPrefs({ showBreadcrumbs: x })} label={String(prefs.showBreadcrumbs)} /></Row>
            <Row label="workbench.statusBar.visible" desc="shows Globex session + NY/Chicago/UTC clocks"><Toggle checked={prefs.showStatusBar} onChange={(x) => setPrefs({ showStatusBar: x })} label={String(prefs.showStatusBar)} /></Row>
            <Row label="tabs.closeAll"><Btn size="sm" onClick={() => { localStorage.removeItem("vault-tabs"); window.location.reload(); }}>close all editor tabs</Btn></Row>
          </Panel>
        )}

        {tab === "dashboard" && (
          <Panel title="dashboard.widgets — order & visibility">
            <div className="space-y-1">
              {prefs.dashboardWidgets.map((w, i) => {
                const meta = DASHBOARD_WIDGETS.find((d) => d.id === w.id);
                const move = (dir: -1 | 1) => {
                  const arr = [...prefs.dashboardWidgets];
                  const j = i + dir;
                  if (j < 0 || j >= arr.length) return;
                  [arr[i], arr[j]] = [arr[j], arr[i]];
                  setPrefs({ dashboardWidgets: arr });
                };
                return (
                  <div key={w.id} className="flex items-center gap-2 rounded-v border border-v-border bg-v-bg px-2 py-1 text-xs">
                    <span className="w-5 text-v-cmt">{i + 1}</span>
                    <Toggle checked={w.visible} onChange={(x) => setPrefs({ dashboardWidgets: prefs.dashboardWidgets.map((y) => (y.id === w.id ? { ...y, visible: x } : y)) })} />
                    <span className={w.visible ? "" : "text-v-cmt line-through"}>{meta?.label}</span>
                    <span className="ml-auto flex gap-1">
                      <Btn size="sm" variant="ghost" disabled={i === 0} onClick={() => move(-1)}>↑</Btn>
                      <Btn size="sm" variant="ghost" disabled={i === prefs.dashboardWidgets.length - 1} onClick={() => move(1)}>↓</Btn>
                    </span>
                  </div>
                );
              })}
            </div>
          </Panel>
        )}

        {tab === "formats" && (
          <Panel title="formats">
            <Row label="pnl.currency" desc="ISO 4217 code">
              <Select value={prefs.currency} onChange={(x) => setPrefs({ currency: x })} options={["USD", "EUR", "GBP", "JPY", "CHF", "CAD", "AUD", "HKD", "SGD"]} />
            </Row>
            <Row label="pnl.decimals"><Select value={String(prefs.pnlDecimals)} onChange={(x) => setPrefs({ pnlDecimals: Number(x) })} options={["0", "1", "2"]} /></Row>
            <Row label="date.format" desc={v.fmt.date(new Date().toISOString())}>
              <Select value={prefs.dateFormat} onChange={(x) => setPrefs({ dateFormat: x as Prefs["dateFormat"] })} options={[{ value: "iso", label: "ISO 2025-01-31" }, { value: "us", label: "US 01/31/2025" }, { value: "eu", label: "EU 31.01.2025" }, { value: "relative", label: "relative (3d ago)" }]} />
            </Row>
            <Row label="safety.confirmDeletes"><Toggle checked={prefs.confirmDeletes} onChange={(x) => setPrefs({ confirmDeletes: x })} label={String(prefs.confirmDeletes)} /></Row>
          </Panel>
        )}

        {tab === "profile" && (
          <Panel title="profile">
            <div className="grid max-w-xl gap-3">
              <Field label="display_name" type="str"><Input value={profile.display_name} onChange={(e) => setProfile({ ...profile, display_name: e.target.value })} /></Field>
              <Field label="bio" type="str"><Textarea rows={3} value={profile.bio} onChange={(e) => setProfile({ ...profile, bio: e.target.value })} placeholder="e.g. NQ scalper, writes the execution layer" /></Field>
              <Field label="avatar_color" type="hex"><input type="color" value={profile.avatar_color} onChange={(e) => setProfile({ ...profile, avatar_color: e.target.value })} /></Field>
              <div><Btn variant="primary" onClick={async () => {
                try {
                  await api("me", { method: "PATCH", body: profile });
                  setMe(profile);
                  toast("profile saved");
                } catch (e) { toast(String(e), "err"); }
              }}>save profile</Btn></div>
            </div>
          </Panel>
        )}

        {tab === "keys" && <ApiKeysPanel />}
        {tab === "security" && (
          <div className="grid gap-v lg:grid-cols-2">
            <Panel title="passwd">
              <div className="space-y-2">
                <Field label="current"><Input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" /></Field>
                <Field label="new" hint="min 8 chars — other sessions are signed out"><Input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" /></Field>
                <Field label="confirm"><Input type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" /></Field>
                <Btn variant="primary" disabled={!pw.current || pw.next.length < 8 || pw.next !== pw.confirm} onClick={async () => {
                  try {
                    await api("me/password", { body: { current: pw.current, next: pw.next } });
                    setPw({ current: "", next: "", confirm: "" });
                    toast("password changed");
                  } catch (e) { toast(e instanceof Error ? e.message : String(e), "err"); }
                }}>change password</Btn>
                {pw.next && pw.confirm && pw.next !== pw.confirm && <div className="text-xs text-v-err">passwords don&apos;t match</div>}
              </div>
            </Panel>
            <Panel title="sessions">
              <div className="space-y-2 text-xs">
                <div className="text-v-muted">Signed in as <span className="text-v-fg">@{me.username}</span> ({me.role}). Sessions last 14 days.</div>
                <Btn variant="danger" onClick={async () => {
                  if (!(await confirm("Sign out of every device, including this one?"))) return;
                  await api("me/signout-all", { method: "POST" });
                  router.push("/vault/login");
                }}>sign out everywhere</Btn>
                <div className="pt-3 text-v-muted">Data export (everything you can see, as JSON):</div>
                <a href="/api/vault/export" download className="inline-flex rounded-v border border-v-border bg-v-bg3 px-3 py-1 text-xs hover:border-v-accent">⤓ export vault</a>
              </div>
            </Panel>
          </div>
        )}

        {tab === "json" && (
          <Panel file="settings.json" actions={<Btn size="sm" variant="primary" disabled={!!jsonErr} onClick={() => {
            try {
              setPrefs(JSON.parse(json));
              toast("settings.json applied");
            } catch (e) { toast(String(e), "err"); }
          }}>:w apply</Btn>}>
            <Textarea rows={28} value={json} spellCheck={false} onChange={(e) => {
              setJson(e.target.value);
              try { JSON.parse(e.target.value); setJsonErr(null); } catch (x) { setJsonErr(x instanceof Error ? x.message : "invalid"); }
            }} />
            {jsonErr && <div className="mt-1 text-xs text-v-err">SyntaxError: {jsonErr}</div>}
            <div className="mt-1 text-[11px] text-v-cmt">{"// "}copy this to share your setup with a friend, or paste theirs and apply.</div>
          </Panel>
        )}
      </div>
    </>
  );
}
