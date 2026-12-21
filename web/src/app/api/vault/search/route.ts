import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { ensureSchema } from "@/lib/vault/bootstrap";
import { requireMember } from "@/lib/vault/session";

export async function GET(req: NextRequest) {
  const { member, error } = await requireMember("viewer", { allowKey: true });
  if (!member) return error;
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  if (!q) return NextResponse.json({ results: [] });
  const like = `%${q}%`;
  await ensureSchema();
  const db = sql();
  const results = await db`
    (SELECT 'strategy' AS type, id, name AS title, slug, stage AS sub, updated_at FROM vault_strategies
      WHERE name ILIKE ${like} OR summary ILIKE ${like} OR hypothesis ILIKE ${like} OR notes_md ILIKE ${like} OR array_to_string(tags, ' ') ILIKE ${like} OR array_to_string(instruments, ' ') ILIKE ${like}
      ORDER BY updated_at DESC LIMIT 15)
    UNION ALL
    (SELECT 'entry', id, title, NULL, kind, updated_at FROM vault_entries
      WHERE (visibility = 'team' OR created_by = ${member.id}) AND (title ILIKE ${like} OR content_md ILIKE ${like} OR array_to_string(tags, ' ') ILIKE ${like})
      ORDER BY updated_at DESC LIMIT 15)
    UNION ALL
    (SELECT 'experiment', id, title, NULL, verdict, updated_at FROM vault_experiments
      WHERE title ILIKE ${like} OR notes_md ILIKE ${like} OR code_ref ILIKE ${like} OR instrument ILIKE ${like} OR array_to_string(tags, ' ') ILIKE ${like}
      ORDER BY updated_at DESC LIMIT 15)
    UNION ALL
    (SELECT 'dataset', id, name, NULL, vendor, updated_at FROM vault_datasets
      WHERE name ILIKE ${like} OR vendor ILIKE ${like} OR quality_notes ILIKE ${like} OR array_to_string(symbols, ' ') ILIKE ${like}
      ORDER BY updated_at DESC LIMIT 10)
    UNION ALL
    (SELECT 'library', id, title, NULL, section, updated_at FROM vault_library
      WHERE (visibility = 'team' OR created_by = ${member.id}) AND (title ILIKE ${like} OR topic ILIKE ${like} OR summary ILIKE ${like} OR formula ILIKE ${like} OR content_md ILIKE ${like} OR array_to_string(tags, ' ') ILIKE ${like})
      ORDER BY updated_at DESC LIMIT 15)
  `;
  return NextResponse.json({ results });
}
