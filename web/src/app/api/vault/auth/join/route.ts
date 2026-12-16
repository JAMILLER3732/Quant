import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { createMember, findUsableInvite, throttle, validateCredentials } from "@/lib/vault/store";
import { errMsg, logActivity, setSessionCookie } from "@/lib/vault/session";

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  if (!throttle(`join:${ip}`, 15)) return NextResponse.json({ error: "Too many attempts. Try later." }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const code = String(body.code ?? "");
  const username = String(body.username ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const { invite, reason } = await findUsableInvite(code);
  if (!invite) return NextResponse.json({ error: reason }, { status: 403 });
  const invalid = validateCredentials(username, password);
  if (invalid) return NextResponse.json({ error: invalid }, { status: 422 });
  const taken = await sql()`SELECT 1 FROM vault_members WHERE username = ${username}`;
  if (taken.length) return NextResponse.json({ error: "That username is taken." }, { status: 409 });

  // Claim a use atomically so a single-use code can't be redeemed twice.
  const claimed = await sql()`
    UPDATE vault_invites SET uses = uses + 1
    WHERE id = ${invite.id} AND uses < max_uses AND NOT revoked
    RETURNING created_by, role
  `;
  if (!claimed.length) return NextResponse.json({ error: "This invite was just used up." }, { status: 409 });
  try {
    const m = await createMember({
      username,
      password,
      displayName: String(body.display_name ?? "").slice(0, 60),
      role: claimed[0].role,
      invitedBy: claimed[0].created_by,
    });
    await logActivity(m.id, "join", "member", m.id, "joined the vault");
    const res = NextResponse.json({ ok: true });
    await setSessionCookie(res, m.id, m.session_epoch);
    return res;
  } catch (e) {
    await sql()`UPDATE vault_invites SET uses = uses - 1 WHERE id = ${invite.id}`;
    return NextResponse.json({ error: errMsg(e) }, { status: 500 });
  }
}
