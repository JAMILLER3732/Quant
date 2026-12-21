"use client";

import { useState } from "react";
import { useFetch, useTabTitle } from "@/lib/vault/client";
import type { Activity } from "@/lib/vault/types";
import { ActivityList } from "@/components/vault/parts";
import { ErrorBox, Loading, PageHeader, Panel, Select } from "@/components/vault/ui";

export default function ActivityPage() {
  useTabTitle("git.log");
  const [limit, setLimit] = useState("200");
  const [type, setType] = useState("");
  const { data, error } = useFetch<{ activity: Activity[] }>(`activity?limit=${limit}`);
  const items = (data?.activity ?? []).filter((a) => !type || a.target_type === type);
  return (
    <>
      <PageHeader
        path={["git.log"]}
        title="git log --all --oneline"
        actions={
          <>
            <div className="w-40"><Select value={type} onChange={setType} placeholder="type: *" options={["strategy", "entry", "experiment", "dataset", "library", "member", "invite", "workspace"]} /></div>
            <div className="w-28"><Select value={limit} onChange={setLimit} options={["50", "200", "500"]} /></div>
          </>
        }
      />
      <Panel>{error ? <ErrorBox error={error} /> : data ? <ActivityList items={items} /> : <Loading />}</Panel>
    </>
  );
}
