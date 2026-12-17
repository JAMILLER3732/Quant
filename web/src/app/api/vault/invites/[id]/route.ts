import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { logActivity, requireMember } from "@/lib/vault/session";

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { member, error } = await requireMember("admin");
  if (!member) return error;
  const { id } = await params;
  await sql()`UPDATE vault_invites SET revoked = true WHERE id = ${Number(id)}`;
  await logActivity(member.id, "revoke", "invite", Number(id), "revoked an invite");
  return NextResponse.json({ ok: true });
}
