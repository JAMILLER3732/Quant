import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { mergePrefs } from "@/lib/vault/prefs";
import { requireMember } from "@/lib/vault/session";

export async function GET() {
  const { member, error } = await requireMember();
  if (!member) return error;
  return NextResponse.json({ member });
}

export async function PATCH(req: NextRequest) {
  const { member, error } = await requireMember();
  if (!member) return error;
  const body = await req.json().catch(() => ({}));
  if (body.prefs && typeof body.prefs === "object") {
    const prefs = mergePrefs({ ...member.prefs, ...body.prefs });
    const json = JSON.stringify(prefs);
    if (json.length > 50_000) return NextResponse.json({ error: "Preferences too large." }, { status: 413 });
    await sql()`UPDATE vault_members SET prefs = ${sql().json(prefs as never)} WHERE id = ${member.id}`;
  }
  if (body.display_name !== undefined)
    await sql()`UPDATE vault_members SET display_name = ${String(body.display_name).slice(0, 60)} WHERE id = ${member.id}`;
  if (body.bio !== undefined) await sql()`UPDATE vault_members SET bio = ${String(body.bio).slice(0, 2000)} WHERE id = ${member.id}`;
  if (body.avatar_color !== undefined && /^#[0-9a-f]{6}$/i.test(body.avatar_color))
    await sql()`UPDATE vault_members SET avatar_color = ${body.avatar_color} WHERE id = ${member.id}`;
  return NextResponse.json({ ok: true });
}
