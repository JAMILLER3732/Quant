import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { ensureSchema } from "@/lib/vault/bootstrap";
import { errMsg, requireMember } from "@/lib/vault/session";

// Terminal workspace items (signal models, portfolios, scripts, alpha models,
// research notes, journal trades). Members see their own and shared items;
// only the author (or an owner / admin) changes or removes one.
const KINDS = ["signal", "portfolio", "script", "alpha", "note", "trade", "dataset"];
const MAX_BYTES = 400_000;

export async function GET(req: NextRequest) {
  const { member, error } = await requireMember("viewer");
  if (!member) return error;
  const kind = req.nextUrl.searchParams.get("kind") ?? "";
  if (!KINDS.includes(kind)) return NextResponse.json({ error: "Unknown kind." }, { status: 400 });
  await ensureSchema();
  const rows = await sql()`
    SELECT i.id, i.kind, i.name, i.data, i.shared, i.created_at, i.updated_at, i.member_id, m.display_name, m.username
    FROM vault_terminal_items i LEFT JOIN vault_members m ON m.id = i.member_id
    WHERE i.kind = ${kind} AND (i.member_id = ${member.id} OR i.shared)
    ORDER BY i.updated_at DESC LIMIT 500`;
  return NextResponse.json({ items: rows.map((r) => ({ ...r, mine: r.member_id === member.id, author: r.display_name || r.username })) });
}

export async function PUT(req: NextRequest) {
  const { member, error } = await requireMember("member");
  if (!member) return error;
  const b = await req.json().catch(() => ({}));
  try {
    if (!KINDS.includes(b.kind)) throw new Error("Unknown kind.");
    const name = String(b.name ?? "").trim().slice(0, 120) || "Untitled";
    const data = b.data && typeof b.data === "object" ? b.data : {};
    if (JSON.stringify(data).length > MAX_BYTES) throw new Error("That item is too large to save (400 KB at most).");
    const shared = !!b.shared;
    await ensureSchema();
    if (b.id) {
      const id = Number(b.id);
      const [row] = await sql()`SELECT member_id FROM vault_terminal_items WHERE id = ${id}`;
      if (!row) throw new Error("Not found.");
      if (row.member_id !== member.id && member.role !== "owner" && member.role !== "admin") throw new Error("Only its author can change this.");
      const [r] = await sql()`UPDATE vault_terminal_items SET name = ${name}, data = ${sql().json(data)}, shared = ${shared}, updated_at = now() WHERE id = ${id} RETURNING id`;
      return NextResponse.json({ id: r.id });
    }
    const [{ n }] = await sql()`SELECT count(*)::int AS n FROM vault_terminal_items WHERE member_id = ${member.id} AND kind = ${b.kind}`;
    if (n >= 500) throw new Error("You have 500 of these already; remove some first.");
    const [r] = await sql()`INSERT INTO vault_terminal_items (member_id, kind, name, data, shared) VALUES (${member.id}, ${b.kind}, ${name}, ${sql().json(data)}, ${shared}) RETURNING id`;
    return NextResponse.json({ id: r.id });
  } catch (e) {
    return NextResponse.json({ error: errMsg(e) }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const { member, error } = await requireMember("member");
  if (!member) return error;
  const id = Number(req.nextUrl.searchParams.get("id"));
  await ensureSchema();
  const [row] = await sql()`SELECT member_id FROM vault_terminal_items WHERE id = ${id}`;
  if (!row) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (row.member_id !== member.id && member.role !== "owner" && member.role !== "admin") return NextResponse.json({ error: "Only its author can remove this." }, { status: 403 });
  await sql()`DELETE FROM vault_terminal_items WHERE id = ${id}`;
  return NextResponse.json({ ok: true });
}
