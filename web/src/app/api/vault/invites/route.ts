import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { logActivity, requireMember } from "@/lib/vault/session";
import { newInviteCode } from "@/lib/vault/store";

export async function GET() {
  const { member, error } = await requireMember("admin");
  if (!member) return error;
  const invites = await sql()`
    SELECT i.*, COALESCE(NULLIF(m.display_name, ''), m.username) AS created_by_name
    FROM vault_invites i LEFT JOIN vault_members m ON m.id = i.created_by
    ORDER BY i.created_at DESC
  `;
  return NextResponse.json({ invites });
}

export async function POST(req: NextRequest) {
  const { member, error } = await requireMember("admin");
  if (!member) return error;
  const body = await req.json().catch(() => ({}));
  const role = ["admin", "member", "viewer"].includes(body.role) ? body.role : "member";
  if (role === "admin" && member.role !== "owner") {
    return NextResponse.json({ error: "Only the owner can mint admin invites." }, { status: 403 });
  }
  const maxUses = Math.min(Math.max(Number(body.max_uses) || 1, 1), 100);
  const days = Number(body.expires_days);
  const expires = Number.isFinite(days) && days > 0 ? new Date(Date.now() + days * 86400000) : null;
  const code = newInviteCode();
  const rows = await sql()`
    INSERT INTO vault_invites (code, role, note, max_uses, expires_at, created_by)
    VALUES (${code}, ${role}, ${String(body.note ?? "").slice(0, 200)}, ${maxUses}, ${expires}, ${member.id})
    RETURNING *
  `;
  await logActivity(member.id, "invite", "invite", rows[0].id, `minted a ${role} invite${body.note ? ` (${body.note})` : ""}`);
  return NextResponse.json({ invite: rows[0] }, { status: 201 });
}
