import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { logActivity, requireMember } from "@/lib/vault/session";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { member, error } = await requireMember("admin");
  if (!member) return error;
  const id = Number((await params).id);
  const target = (await sql()`SELECT id, username, role FROM vault_members WHERE id = ${id}`)[0];
  if (!target) return NextResponse.json({ error: "Member not found." }, { status: 404 });
  if (target.role === "owner") return NextResponse.json({ error: "The owner account can't be changed here." }, { status: 403 });
  if (target.role === "admin" && member.role !== "owner")
    return NextResponse.json({ error: "Only the owner can modify admins." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  if (body.role !== undefined) {
    if (!["admin", "member", "viewer"].includes(body.role)) return NextResponse.json({ error: "Invalid role." }, { status: 422 });
    if (body.role === "admin" && member.role !== "owner") return NextResponse.json({ error: "Only the owner can promote to admin." }, { status: 403 });
    await sql()`UPDATE vault_members SET role = ${body.role} WHERE id = ${id}`;
    await logActivity(member.id, "role", "member", id, `set ${target.username}'s role to ${body.role}`);
  }
  if (body.disabled !== undefined) {
    const disabled = !!body.disabled;
    // bump the epoch so any live session for that member dies immediately
    await sql()`UPDATE vault_members SET disabled = ${disabled}, session_epoch = session_epoch + 1 WHERE id = ${id}`;
    await logActivity(member.id, disabled ? "disable" : "enable", "member", id, `${disabled ? "disabled" : "re-enabled"} ${target.username}`);
  }
  return NextResponse.json({ ok: true });
}
