import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { ensureSchema } from "@/lib/vault/bootstrap";
import { requireMember } from "@/lib/vault/session";
import { getConfig } from "@/lib/vault/store";

// Full JSON dump of everything this member can see — a portable backup.
export async function GET(req: NextRequest) {
  const { member, error } = await requireMember();
  if (!member) return error;
  await ensureSchema();
  const db = sql();
  const [strategies, entries, experiments, datasets, comments, members, library] = await Promise.all([
    db`SELECT * FROM vault_strategies ORDER BY id`,
    db`SELECT * FROM vault_entries WHERE visibility = 'team' OR created_by = ${member.id} ORDER BY id`,
    db`SELECT * FROM vault_experiments ORDER BY id`,
    db`SELECT * FROM vault_datasets ORDER BY id`,
    db`SELECT * FROM vault_comments ORDER BY id`,
    db`SELECT id, username, display_name, role FROM vault_members ORDER BY id`,
    db`SELECT * FROM vault_library WHERE visibility = 'team' OR created_by = ${member.id} ORDER BY id`,
  ]);
  const only = req.nextUrl.searchParams.get("only");
  const payload = {
    exported_at: new Date().toISOString(),
    exported_by: member.username,
    config: await getConfig(),
    members,
    strategies,
    entries,
    experiments,
    datasets,
    library,
    comments,
  };
  const data = only && only in payload ? { [only]: payload[only as keyof typeof payload] } : payload;
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="vault-export-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
