import { NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { requireMember } from "@/lib/vault/session";

export async function GET() {
  const { member, error } = await requireMember();
  if (!member) return error;
  const db = sql();
  const [counts, stages, verdicts, kinds, weekly] = await Promise.all([
    db`SELECT
        (SELECT count(*)::int FROM vault_strategies) AS strategies,
        (SELECT count(*)::int FROM vault_entries WHERE visibility = 'team' OR created_by = ${member.id}) AS entries,
        (SELECT count(*)::int FROM vault_experiments) AS experiments,
        (SELECT count(*)::int FROM vault_datasets) AS datasets,
        (SELECT count(*)::int FROM vault_members WHERE NOT disabled) AS members,
        (SELECT count(*)::int FROM vault_comments) AS comments`,
    db`SELECT stage, count(*)::int AS n FROM vault_strategies GROUP BY stage`,
    db`SELECT verdict, count(*)::int AS n FROM vault_experiments GROUP BY verdict`,
    db`SELECT kind, count(*)::int AS n FROM vault_entries WHERE visibility = 'team' OR created_by = ${member.id} GROUP BY kind`,
    db`SELECT to_char(date_trunc('week', created_at), 'YYYY-MM-DD') AS week, count(*)::int AS n
       FROM vault_activity WHERE created_at > now() - interval '12 weeks' GROUP BY 1 ORDER BY 1`,
  ]);
  return NextResponse.json({ counts: counts[0], stages, verdicts, kinds, weekly });
}
