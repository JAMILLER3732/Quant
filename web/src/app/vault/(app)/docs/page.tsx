"use client";

import { useState } from "react";
import { useFetch, useTabTitle } from "@/lib/vault/client";
import { GUIDE_MD } from "@/lib/vault/guide";
import Markdown from "@/components/vault/Markdown";
import { useVault } from "@/components/vault/VaultContext";
import { Btn, ErrorBox, Loading, PageHeader, Panel, TabBar } from "@/components/vault/ui";

type Tab = "guide" | "api";

export default function DocsPage() {
  useTabTitle("docs.md");
  const { toast } = useVault();
  const [tab, setTab] = useState<Tab>("guide");
  const docs = useFetch<{ markdown: string }>(tab === "api" ? "docs?format=json" : null);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const aiUrl = `${origin}/api/vault/docs`;

  return (
    <>
      <PageHeader
        path={["docs.md"]}
        title="Docs & API"
        sub="how the vault works — for you, your friends, and any AI you connect"
        actions={
          <Btn size="sm" onClick={async () => { await navigator.clipboard.writeText(aiUrl); toast("link copied — give it to any AI"); }}>
            copy AI-readable link
          </Btn>
        }
      />
      <TabBar<Tab> value={tab} onChange={setTab} tabs={[{ id: "guide", label: "guide (plain English)" }, { id: "api", label: "API reference (for AI & code)" }]} />
      <div className="mt-4">
        {tab === "guide" && <Panel file="GUIDE.md"><Markdown>{GUIDE_MD}</Markdown></Panel>}
        {tab === "api" && (docs.error ? <ErrorBox error={docs.error} /> : !docs.data ? <Loading /> : (
          <Panel file="API.md"><Markdown>{docs.data.markdown}</Markdown></Panel>
        ))}
      </div>
    </>
  );
}
