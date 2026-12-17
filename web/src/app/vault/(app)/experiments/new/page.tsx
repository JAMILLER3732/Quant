"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api, emitChange, useTabTitle } from "@/lib/vault/client";
import type { Experiment, Strategy } from "@/lib/vault/types";
import ExperimentForm, { type ExperimentDraft } from "@/components/vault/forms/ExperimentForm";
import { useVault } from "@/components/vault/VaultContext";
import { Loading, PageHeader } from "@/components/vault/ui";

function NewExperiment() {
  useTabTitle("new_run.json");
  const router = useRouter();
  const sp = useSearchParams();
  const { toast } = useVault();
  const [initial, setInitial] = useState<ExperimentDraft | null>(null);

  useEffect(() => {
    (async () => {
      const clone = sp.get("clone");
      const strategy = sp.get("strategy");
      if (clone) {
        const { item } = await api<{ item: Experiment }>(`r/experiments/${clone}`);
        setInitial({
          ...item,
          id: undefined,
          title: `${item.title} (copy)`,
          trades: [],
          metrics: {},
          verdict: "pending",
          notes_md: `Cloned from [[exp:${item.id}]]\n\n`,
        });
      } else if (strategy) {
        const { item } = await api<{ item: Strategy }>(`r/strategies/${strategy}`);
        setInitial({ strategy_id: item.id, instrument: item.instruments[0] ?? "", timeframe: item.timeframe, params: item.params });
      } else setInitial({});
    })().catch((e) => {
      toast(String(e), "err");
      setInitial({});
    });
  }, [sp, toast]);

  if (!initial) return <Loading />;
  return (
    <>
      <PageHeader path={["experiments", "new"]} title="./run_backtest --log" sub="record a backtest / walk-forward / paper / live run and its results" />
      <ExperimentForm
        initial={initial}
        draftKey={sp.get("clone") ? undefined : "exp:new"}
        submitLabel="log run"
        onCancel={() => router.back()}
        onSubmit={async (d) => {
          const { item } = await api<{ item: Experiment }>("r/experiments", { body: d });
          emitChange();
          toast(`logged run #${item.id}`);
          router.push(`/vault/experiments/${item.id}`);
        }}
      />
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <NewExperiment />
    </Suspense>
  );
}
