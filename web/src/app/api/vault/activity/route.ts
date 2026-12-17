import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { requireMember } from "@/lib/vault/session";

export async function GET(req: NextRequest) {
  const { member, error } = await requireMember();
  if (!member) return error;
  const limit = Math.min(Number(req.nextUrl.searchParams.get("limit")) || 50, 500);
  const type = req.nextUrl.searchParams.get("type");
  const tid = req.nextUrl.searchParams.get("id");
  const filter = type && tid ? sql()`WHERE a.target_type = ${type} AND a.target_id = ${Number(tid)}` : sql()``;
  const activity = await sql()`
    SELECT a.*, m.username, COALESCE(NULLIF(m.display_name, ''), m.username) AS author, m.avatar_color
    FROM vault_activity a LEFT JOIN vault_members m ON m.id = a.member_id
    ${filter}
    ORDER BY a.created_at DESC LIMIT ${limit}
  `;
  return NextResponse.json({ activity });
}
