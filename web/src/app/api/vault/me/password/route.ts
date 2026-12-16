import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { checkPassword, hashPassword } from "@/lib/vault/store";
import { requireMember, setSessionCookie } from "@/lib/vault/session";

export async function POST(req: NextRequest) {
  const { member, error } = await requireMember();
  if (!member) return error;
  const body = await req.json().catch(() => ({}));
  const current = String(body.current ?? "");
  const next = String(body.next ?? "");
  const row = (await sql()`SELECT password_hash FROM vault_members WHERE id = ${member.id}`)[0];
  if (!(await checkPassword(current, row.password_hash))) return NextResponse.json({ error: "Current password is wrong." }, { status: 401 });
  if (next.length < 8) return NextResponse.json({ error: "New password must be at least 8 characters." }, { status: 422 });
  const hash = await hashPassword(next);
  const r = await sql()`
    UPDATE vault_members SET password_hash = ${hash}, session_epoch = session_epoch + 1 WHERE id = ${member.id} RETURNING session_epoch
  `;
  const res = NextResponse.json({ ok: true });
  await setSessionCookie(res, member.id, r[0].session_epoch);
  return res;
}
