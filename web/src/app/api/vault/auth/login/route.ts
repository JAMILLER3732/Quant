import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { checkPassword, throttle } from "@/lib/vault/store";
import { setSessionCookie } from "@/lib/vault/session";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const username = String(body.username ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  if (!throttle(`login:${ip}:${username}`, 8)) {
    return NextResponse.json({ error: "Too many attempts. Wait 10 minutes." }, { status: 429 });
  }
  const rows = await sql()`SELECT id, password_hash, disabled, session_epoch FROM vault_members WHERE username = ${username} LIMIT 1`;
  const m = rows[0];
  // Always run bcrypt to keep timing similar for unknown users.
  const ok = await checkPassword(password, m?.password_hash ?? "$2a$11$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva");
  if (!m || !ok) return NextResponse.json({ error: "Invalid username or password." }, { status: 401 });
  if (m.disabled) return NextResponse.json({ error: "This account is disabled." }, { status: 403 });
  const res = NextResponse.json({ ok: true });
  await setSessionCookie(res, m.id, m.session_epoch);
  return res;
}
