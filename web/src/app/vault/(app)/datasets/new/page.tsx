"use client";

import { useRouter } from "next/navigation";
import { api, emitChange, useTabTitle } from "@/lib/vault/client";
import type { Dataset } from "@/lib/vault/types";
import DatasetForm from "@/components/vault/forms/DatasetForm";
import { useVault } from "@/components/vault/VaultContext";
import { PageHeader } from "@/components/vault/ui";

export default function NewDataset() {
  useTabTitle("new_dataset.yaml");
  const router = useRouter();
  const { toast } = useVault();
  return (
    <>
      <PageHeader path={["datasets", "new"]} title="register dataset" sub="document where the data came from, how contracts were rolled, and its known issues" />
      <DatasetForm
        initial={{}}
        submitLabel="register"
        onCancel={() => router.back()}
        onSubmit={async (d) => {
          const { item } = await api<{ item: Dataset }>("r/datasets", { body: d });
          emitChange();
          toast("dataset registered");
          router.push(`/vault/datasets/${item.id}`);
        }}
      />
    </>
  );
}
