import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { atLeast, requireMember } from "@/lib/vault/session";

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { member, error } = await requireMember();
  if (!member) return error;
  const id = Number((await params).id);
  const c = (await sql()`SELECT created_by FROM vault_comments WHERE id = ${id}`)[0];
  if (!c) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (c.created_by !== member.id && !atLeast(member.role, "admin"))
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  await sql()`DELETE FROM vault_comments WHERE id = ${id}`;
  return NextResponse.json({ ok: true });
}
