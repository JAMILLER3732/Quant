import { NextRequest, NextResponse } from "next/server";
import { atLeast, errMsg, logActivity, requireMember, viaSuffix } from "@/lib/vault/session";
import { ensureSchema } from "@/lib/vault/bootstrap";
import { deleteRecord, getRecord, isResource, recordOwner, RESOURCES, updateRecord, ValidationError } from "@/lib/vault/resources";

type Ctx = { params: Promise<{ resource: string; id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { member, error } = await requireMember("viewer", { allowKey: true });
  if (!member) return error;
  const { resource, id } = await params;
  if (!isResource(resource)) return NextResponse.json({ error: "Unknown resource." }, { status: 404 });
  if (resource === "library") await ensureSchema();
  const item = await getRecord(resource, member.id, id);
  if (!item) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return NextResponse.json({ item });
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { member, error } = await requireMember("member", { allowKey: true });
  if (!member) return error;
  const { resource, id } = await params;
  if (!isResource(resource)) return NextResponse.json({ error: "Unknown resource." }, { status: 404 });
  if (resource === "library") await ensureSchema();
  const numId = Number(id);
  const before = await getRecord(resource, member.id, String(numId));
  if (!before) return NextResponse.json({ error: "Not found." }, { status: 404 });
  // private records are editable only by their author
  if (RESOURCES[resource].privateEntries && before.visibility === "private" && before.created_by !== member.id)
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  // someone else hiding a shared page would take it away from its author
  if (resource === "library" && "visibility" in body && body.visibility !== before.visibility && before.created_by !== member.id)
    return NextResponse.json({ error: "Only the author can change who sees this page." }, { status: 403 });
  try {
    const item = await updateRecord(resource, member.id, numId, body);
    const def = RESOURCES[resource];
    const title = String(item?.[def.titleCol] ?? "");
    const changes: string[] = [];
    if ("stage" in body && body.stage !== before.stage) changes.push(`moved “${title}” ${before.stage} → ${body.stage}`);
    if ("verdict" in body && body.verdict !== before.verdict) changes.push(`marked “${title}” as ${body.verdict}`);
    if ("version" in body && body.version !== before.version) changes.push(`bumped “${title}” to ${body.version}`);
    const isPrivate = RESOURCES[resource].privateEntries && item?.visibility === "private";
    if (!isPrivate && !body._silent)
      await logActivity(member.id, changes.length ? "transition" : "update", def.targetType, numId, (changes.join("; ") || `edited ${def.targetType} “${title}”`) + viaSuffix(member));
    return NextResponse.json({ item });
  } catch (e) {
    const status = e instanceof ValidationError ? 422 : 500;
    return NextResponse.json({ error: errMsg(e) }, { status });
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { member, error } = await requireMember("member");
  if (!member) return error;
  const { resource, id } = await params;
  if (!isResource(resource)) return NextResponse.json({ error: "Unknown resource." }, { status: 404 });
  if (resource === "library") await ensureSchema();
  const owner = await recordOwner(resource, Number(id));
  if (!owner) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (owner.created_by !== member.id && !atLeast(member.role, "admin"))
    return NextResponse.json({ error: "Only the author or an admin can delete this." }, { status: 403 });
  await deleteRecord(resource, Number(id));
  if (owner.visibility !== "private")
    await logActivity(member.id, "delete", RESOURCES[resource].targetType, Number(id), `deleted ${RESOURCES[resource].targetType} “${owner.title}”`);
  return NextResponse.json({ ok: true });
}
