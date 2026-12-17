import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { MAX_KEYS_PER_MEMBER, newApiKey } from "@/lib/vault/apikeys";
import { atLeast, logActivity, requireMember } from "@/lib/vault/session";

// Personal API keys. Managed only from a signed-in browser session: a key can
// never mint, list or revoke keys.

export async function GET(req: NextRequest) {
  const { member, error } = await requireMember("viewer");
  if (!member) return error;
  const all = req.nextUrl.searchParams.get("all") === "1" && atLeast(member.role, "admin");
  const keys = await sql()`
    SELECT k.id, k.name, k.prefix, k.created_at, k.last_used_at, k.revoked_at, k.member_id,
      COALESCE(NULLIF(m.display_name, ''), m.username) AS member_name
    FROM vault_api_keys k JOIN vault_members m ON m.id = k.member_id
    WHERE ${all} OR k.member_id = ${member.id}
    ORDER BY k.revoked_at IS NOT NULL, k.created_at DESC
  `;
  return NextResponse.json({ keys });
}

export async function POST(req: NextRequest) {
  const { member, error } = await requireMember("viewer"); // viewers get read-only keys
  if (!member) return error;
  const body = await req.json().catch(() => ({}));
  const name = String(body.name ?? "").trim().slice(0, 60) || "Claude";
  const [{ n }] = await sql()`SELECT count(*)::int AS n FROM vault_api_keys WHERE member_id = ${member.id} AND revoked_at IS NULL`;
  if (n >= MAX_KEYS_PER_MEMBER)
    return NextResponse.json({ error: `You already have ${MAX_KEYS_PER_MEMBER} active keys. Revoke one first.` }, { status: 409 });
  const { key, prefix, hash } = newApiKey();
  const rows = await sql()`
    INSERT INTO vault_api_keys (member_id, name, prefix, key_hash)
    VALUES (${member.id}, ${name}, ${prefix}, ${hash})
    RETURNING id, name, prefix, created_at, last_used_at, revoked_at, member_id
  `;
  await logActivity(member.id, "key", "key", rows[0].id, `created API key “${name}”`);
  // The full key is returned exactly once; only its hash is stored.
  return NextResponse.json({ key, item: rows[0] }, { status: 201 });
}
