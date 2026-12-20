import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { ensureSchema } from "@/lib/vault/bootstrap";
import { requireMember } from "@/lib/vault/session";

// The desk's channels (SOCL). GET ?channel=general&after=ID, POST {channel, body}.
const CHANNEL = /^[a-z0-9-]{1,32}$/;

export async function GET(req: NextRequest) {
  const { member, error } = await requireMember("viewer");
  if (!member) return error;
  await ensureSchema();
  const p = req.nextUrl.searchParams;
  const channel = p.get("channel") ?? "general";
  if (!CHANNEL.test(channel)) return NextResponse.json({ error: "Bad channel." }, { status: 400 });
  const after = Number(p.get("after")) || 0;
  const rows = await sql()`
    SELECT x.id, x.body, x.created_at, x.member_id, m.display_name, m.username, m.avatar_color FROM (
      SELECT * FROM vault_terminal_messages WHERE channel = ${channel} AND id > ${after} ORDER BY id DESC LIMIT 200
    ) x LEFT JOIN vault_members m ON m.id = x.member_id ORDER BY x.id`;
  const channels = await sql()`SELECT channel, count(*)::int AS n, max(created_at) AS last FROM vault_terminal_messages GROUP BY channel ORDER BY max(created_at) DESC LIMIT 50`;
  const people = await sql()`SELECT id, display_name, username, role, avatar_color, last_seen_at FROM vault_members WHERE NOT disabled ORDER BY last_seen_at DESC NULLS LAST LIMIT 100`;
  return NextResponse.json({ messages: rows, channels, people, me: member.id });
}

export async function POST(req: NextRequest) {
  const { member, error } = await requireMember("member");
  if (!member) return error;
  const b = await req.json().catch(() => ({}));
  const channel = String(b.channel ?? "general");
  const body = String(b.body ?? "").trim().slice(0, 4000);
  if (!CHANNEL.test(channel) || !body) return NextResponse.json({ error: "Write a message first." }, { status: 400 });
  await ensureSchema();
  const [r] = await sql()`INSERT INTO vault_terminal_messages (channel, member_id, body) VALUES (${channel}, ${member.id}, ${body}) RETURNING id`;
  return NextResponse.json({ id: r.id });
}
