import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { mergePrefs, type Prefs } from "./prefs";
import { bearerKey, hashApiKey } from "./apikeys";
import { ensureSchema } from "./bootstrap";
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
  /** Set when the request was authenticated with a personal API key. */
  via?: { keyId: number; keyName: string };
};

const RANK: Record<Role, number> = { viewer: 0, member: 1, admin: 2, owner: 3 };

export function atLeast(role: Role, min: Role): boolean {
  return RANK[role] >= RANK[min];
}

const MEMBER_COLS = "id, username, display_name, role, avatar_color, bio, prefs, disabled, session_epoch, created_at, last_seen_at";

/** Resolve the logged-in member from the session cookie, re-checking the DB
 * so disabled accounts and "sign out everywhere" take effect immediately.
 * With allowKey, an "Authorization: Bearer vk_…" API key is accepted instead. */
export async function currentMember(opts: { allowKey?: boolean } = {}): Promise<Member | null> {
  await ensureSchema();
  if (opts.allowKey) {
    const auth = (await headers()).get("authorization");
    if (auth) {
      const key = bearerKey(auth);
      return key ? memberFromApiKey(key) : null;
    }
  }
  const store = await cookies();
  const claims = await verifyVaultToken(store.get(VAULT_COOKIE)?.value);
  if (!claims) return null;
  const db = sql();
  const rows = await db.unsafe(
    `UPDATE vault_members SET last_seen_at = now() WHERE id = $1 RETURNING ${MEMBER_COLS}`,
    [Number(claims.sub)]
  ) as unknown as Member[];
  const m = rows[0];
  if (!m || m.disabled || m.session_epoch !== claims.ep) return null;
  m.prefs = mergePrefs(m.prefs);
  return m;
}

/** Look up an API key's member. Revoked keys and disabled members get null. */
export async function memberFromApiKey(key: string): Promise<Member | null> {
  const rows = await sql().unsafe(
    `UPDATE vault_api_keys k SET last_used_at = now()
     FROM vault_members m
     WHERE k.key_hash = $1 AND k.revoked_at IS NULL AND m.id = k.member_id AND NOT m.disabled
     RETURNING ${MEMBER_COLS.split(", ").map((c) => "m." + c).join(", ")}, k.id AS key_id, k.name AS key_name`,
    [hashApiKey(key)]
  ) as unknown as (Member & { key_id: number; key_name: string })[];
  const r = rows[0];
  if (!r) return null;
  const { key_id, key_name, ...m } = r;
  return { ...m, prefs: mergePrefs(m.prefs), via: { keyId: key_id, keyName: key_name } };
}

/** " (via Claude laptop)" for activity summaries written through an API key. */
export function viaSuffix(m: Member): string {
  return m.via ? ` (via ${m.via.keyName})` : "";
}

type Guard = { member: Member; error: null } | { member: null; error: NextResponse };

/** API guard: 401 when signed out, 403 when the role is insufficient.
 * API keys are refused unless the route passes allowKey. */
export async function requireMember(min: Role = "viewer", opts: { allowKey?: boolean } = {}): Promise<Guard> {
  let member: Member | null;
  try {
    member = await currentMember(opts);
  } catch (e) {
    return { member: null, error: NextResponse.json({ error: errMsg(e) }, { status: 500 }) };
  }
  if (!member) {
    if (!opts.allowKey && bearerKey((await headers()).get("authorization")))
      return { member: null, error: NextResponse.json({ error: "API keys can't be used for this. Sign in on the website." }, { status: 403 }) };
    const msg = opts.allowKey && (await headers()).get("authorization") ? "Invalid or revoked API key." : "Not signed in.";
    return { member: null, error: NextResponse.json({ error: msg }, { status: 401 }) };
  }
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
