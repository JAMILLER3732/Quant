"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { api, emitChange, useTabTitle } from "@/lib/vault/client";
import type { Strategy } from "@/lib/vault/types";
import StrategyForm from "@/components/vault/forms/StrategyForm";
import { useVault } from "@/components/vault/VaultContext";
import { PageHeader } from "@/components/vault/ui";

function NewStrategy() {
  useTabTitle("new_strategy");
  const router = useRouter();
  const sp = useSearchParams();
  const { toast, me } = useVault();
  return (
    <>
      <PageHeader path={["strategies", "new"]} title="touch new_strategy" sub="define the algorithm, its thesis, and where it sits in the pipeline" />
      <StrategyForm
        initial={{ stage: sp.get("stage") ?? "idea", owner_id: me.id }}
        draftKey="strategy:new"
        submitLabel="create"
        onCancel={() => router.back()}
        onSubmit={async (d) => {
          const { item } = await api<{ item: Strategy }>("r/strategies", { body: d });
          emitChange();
          toast(`created ${item.name}`);
          router.push(`/vault/strategies/${item.slug}`);
        }}
      />
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <NewStrategy />
    </Suspense>
  );
}
