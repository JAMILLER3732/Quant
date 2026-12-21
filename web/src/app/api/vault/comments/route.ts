import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { logActivity, requireMember } from "@/lib/vault/session";

const TYPES = new Set(["strategy", "entry", "experiment", "dataset", "library"]);

export async function GET(req: NextRequest) {
  const { member, error } = await requireMember();
  if (!member) return error;
  const type = req.nextUrl.searchParams.get("type") ?? "";
  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!TYPES.has(type) || !Number.isFinite(id)) return NextResponse.json({ error: "type and id required." }, { status: 422 });
  const comments = await sql()`
    SELECT c.id, c.body, c.created_at, c.created_by, m.username, COALESCE(NULLIF(m.display_name, ''), m.username) AS author, m.avatar_color
    FROM vault_comments c LEFT JOIN vault_members m ON m.id = c.created_by
    WHERE c.target_type = ${type} AND c.target_id = ${id}
    ORDER BY c.created_at ASC
  `;
  return NextResponse.json({ comments });
}

export async function POST(req: NextRequest) {
  const { member, error } = await requireMember("viewer");
  if (!member) return error;
  const b = await req.json().catch(() => ({}));
  const type = String(b.type ?? "");
  const id = Number(b.id);
  const body = String(b.body ?? "").trim();
  if (!TYPES.has(type) || !Number.isFinite(id) || !body) return NextResponse.json({ error: "type, id and body required." }, { status: 422 });
  const rows = await sql()`
    INSERT INTO vault_comments (target_type, target_id, body, created_by)
    VALUES (${type}, ${id}, ${body.slice(0, 20000)}, ${member.id}) RETURNING id
  `;
  await logActivity(member.id, "comment", type, id, `commented: “${body.slice(0, 80)}${body.length > 80 ? "…" : ""}”`);
  return NextResponse.json({ id: rows[0].id }, { status: 201 });
}
