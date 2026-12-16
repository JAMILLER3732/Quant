import { NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { requireMember } from "@/lib/vault/session";

export async function GET() {
  const { member, error } = await requireMember();
  if (!member) return error;
  const members = await sql()`
    SELECT m.id, m.username, m.display_name, m.role, m.avatar_color, m.bio, m.disabled, m.created_at, m.last_seen_at,
      (SELECT username FROM vault_members i WHERE i.id = m.invited_by) AS invited_by_name,
      (SELECT count(*)::int FROM vault_entries e WHERE e.created_by = m.id AND e.visibility = 'team') AS entry_count,
      (SELECT count(*)::int FROM vault_experiments x WHERE x.created_by = m.id) AS experiment_count,
      (SELECT count(*)::int FROM vault_strategies s WHERE s.owner_id = m.id) AS strategy_count
    FROM vault_members m ORDER BY m.created_at
  `;
  return NextResponse.json({ members });
}
