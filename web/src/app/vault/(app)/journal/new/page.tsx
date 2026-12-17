"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { kindById } from "@/lib/vault/config";
import { api, emitChange, useTabTitle } from "@/lib/vault/client";
import type { Entry } from "@/lib/vault/types";
import EntryForm from "@/components/vault/forms/EntryForm";
import { useVault } from "@/components/vault/VaultContext";
import { PageHeader } from "@/components/vault/ui";

function NewEntry() {
  useTabTitle("new_entry.md");
  const router = useRouter();
  const sp = useSearchParams();
  const { config, prefs, toast } = useVault();
  const kind = sp.get("kind") ?? prefs.defaultEntryKind;
  return (
    <>
      <PageHeader path={["journal", "new"]} title="touch journal/new_entry.md" />
      <EntryForm
        initial={{
          kind,
          content_md: kindById(config, kind).template,
          strategy_id: sp.get("strategy") ? Number(sp.get("strategy")) : null,
          experiment_id: sp.get("experiment") ? Number(sp.get("experiment")) : null,
        }}
        draftKey="entry:new"
        submitLabel="commit"
        onCancel={() => router.back()}
        onSubmit={async (d) => {
          const { item } = await api<{ item: Entry }>("r/entries", { body: d });
          emitChange();
          toast("entry committed");
          router.push(`/vault/journal/${item.id}`);
        }}
      />
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <NewEntry />
    </Suspense>
  );
}
