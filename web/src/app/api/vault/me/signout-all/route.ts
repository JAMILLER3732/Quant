import { NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { clearSessionCookie, requireMember } from "@/lib/vault/session";

export async function POST() {
  const { member, error } = await requireMember();
  if (!member) return error;
  await sql()`UPDATE vault_members SET session_epoch = session_epoch + 1 WHERE id = ${member.id}`;
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res);
  return res;
}
