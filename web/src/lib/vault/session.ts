import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { mergePrefs, type Prefs } from "./prefs";
import { VAULT_COOKIE, VAULT_TTL_SECONDS, signVaultToken, verifyVaultToken } from "./token";

export type Role = "owner" | "admin" | "member" | "viewer";

export type Member = {
  id: number;
  username: string;
  display_name: string;
  role: Role;
  avatar_color: string;
  bio: string;
  prefs: Prefs;
  disabled: boolean;
  session_epoch: number;
  created_at: string;
  last_seen_at: string | null;
};

const RANK: Record<Role, number> = { viewer: 0, member: 1, admin: 2, owner: 3 };

export function atLeast(role: Role, min: Role): boolean {
  return RANK[role] >= RANK[min];
}

/** Resolve the logged-in member from the session cookie, re-checking the DB
 * so disabled accounts and "sign out everywhere" take effect immediately. */
export async function currentMember(): Promise<Member | null> {
  const store = await cookies();
  const claims = await verifyVaultToken(store.get(VAULT_COOKIE)?.value);
  if (!claims) return null;
  const db = sql();
  const rows = await db<Member[]>`
    UPDATE vault_members SET last_seen_at = now()
    WHERE id = ${Number(claims.sub)}
    RETURNING id, username, display_name, role, avatar_color, bio, prefs, disabled, session_epoch, created_at, last_seen_at
  `;
  const m = rows[0];
  if (!m || m.disabled || m.session_epoch !== claims.ep) return null;
  m.prefs = mergePrefs(m.prefs);
  return m;
}

type Guard = { member: Member; error: null } | { member: null; error: NextResponse };

/** API guard: 401 when signed out, 403 when the role is insufficient. */
export async function requireMember(min: Role = "viewer"): Promise<Guard> {
  let member: Member | null;
  try {
    member = await currentMember();
  } catch (e) {
    return { member: null, error: NextResponse.json({ error: errMsg(e) }, { status: 500 }) };
  }
  if (!member) return { member: null, error: NextResponse.json({ error: "Not signed in." }, { status: 401 }) };
  if (!atLeast(member.role, min))
    return { member: null, error: NextResponse.json({ error: `Requires ${min} role.` }, { status: 403 }) };
  return { member, error: null };
}

export async function setSessionCookie(res: NextResponse, memberId: number, epoch: number) {
  const token = await signVaultToken(memberId, epoch);
  res.cookies.set(VAULT_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: VAULT_TTL_SECONDS,
  });
}

export function clearSessionCookie(res: NextResponse) {
  res.cookies.set(VAULT_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
}

export function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export async function logActivity(
  memberId: number | null,
  action: string,
  targetType: string,
  targetId: number | null,
  summary: string
) {
  try {
    await sql()`
      INSERT INTO vault_activity (member_id, action, target_type, target_id, summary)
      VALUES (${memberId}, ${action}, ${targetType}, ${targetId}, ${summary.slice(0, 500)})
    `;
  } catch {
    // activity is best-effort; never fail the user's write because of it
  }
}
