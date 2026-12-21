"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { api, emitChange, useTabTitle } from "@/lib/vault/client";
import { refBySlug, sectionById, STARTERS } from "@/lib/vault/library";
import type { LibraryItem } from "@/lib/vault/types";
import LibraryForm, { type LibraryDraft } from "@/components/vault/forms/LibraryForm";
import { useVault } from "@/components/vault/VaultContext";
import { PageHeader } from "@/components/vault/ui";

function NewPage() {
  useTabTitle("new_page.md");
  const router = useRouter();
  const sp = useSearchParams();
  const { toast } = useVault();
  const from = refBySlug(sp.get("from") ?? "");
  const section = sectionById(from?.section ?? sp.get("section") ?? "note");
  const initial: LibraryDraft = from
    ? {
        section: from.section, topic: from.topic, title: from.title, summary: from.summary, formula: from.tex ?? "",
        content_md: (from.vars?.length ? `${from.vars.map(([s, m]) => `- $$${s}$$ ${m}`).join("\n")}\n\n` : "") + from.body,
      }
    : { section: section.id, content_md: STARTERS[section.id] };
  return (
    <>
      <PageHeader path={["methodology", "new"]} title={from ? `Your copy of “${from.title}”` : "New page"} />
      <LibraryForm
        initial={initial}
        draftKey={from ? `library:from:${from.slug}` : "library:new"}
        onCancel={() => router.back()}
        onSubmit={async (d) => {
          const { item } = await api<{ item: LibraryItem }>("r/library", { body: d });
          emitChange();
          toast("saved");
          router.push(`/vault/methodology/${item.id}`);
        }}
      />
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <NewPage />
    </Suspense>
  );
}
