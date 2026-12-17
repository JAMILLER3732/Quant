import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { atLeast, logActivity, requireMember } from "@/lib/vault/session";

type Ctx = { params: Promise<{ id: string }> };

/** Revoke a key: its owner or any admin. */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { member, error } = await requireMember("viewer");
  if (!member) return error;
  const id = Number((await params).id);
  const rows = await sql()`SELECT id, member_id, name FROM vault_api_keys WHERE id = ${id}`;
  const k = rows[0];
  if (!k || (k.member_id !== member.id && !atLeast(member.role, "admin")))
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  await sql()`UPDATE vault_api_keys SET revoked_at = now() WHERE id = ${id} AND revoked_at IS NULL`;
  await logActivity(member.id, "key", "key", id, `revoked API key “${k.name}”`);
  return NextResponse.json({ ok: true });
}
