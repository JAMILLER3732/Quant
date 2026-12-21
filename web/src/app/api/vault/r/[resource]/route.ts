import { NextRequest, NextResponse } from "next/server";
import { ensureSchema } from "@/lib/vault/bootstrap";
import { createRecord, isResource, listRecords, RESOURCES, ValidationError } from "@/lib/vault/resources";
import { errMsg, logActivity, requireMember, viaSuffix } from "@/lib/vault/session";

type Ctx = { params: Promise<{ resource: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const { member, error } = await requireMember("viewer", { allowKey: true });
  if (!member) return error;
  const { resource } = await params;
  if (!isResource(resource)) return NextResponse.json({ error: "Unknown resource." }, { status: 404 });
  const sp = req.nextUrl.searchParams;
  const filters: Record<string, string> = {};
  for (const k of Object.keys(RESOURCES[resource].filters)) {
    const v = sp.get(k);
    if (v) filters[k] = v;
  }
  try {
    if (resource === "library") await ensureSchema(); // table added after the first release
    const items = await listRecords(resource, member.id, {
      q: sp.get("q") ?? undefined,
      filters,
      sort: sp.get("sort") ?? undefined,
      dir: sp.get("dir") === "asc" ? "asc" : "desc",
      limit: Number(sp.get("limit")) || undefined,
      offset: Number(sp.get("offset")) || undefined,
      full: sp.get("full") === "1",
      ids: sp.get("ids") ? sp.get("ids")!.split(",").map(Number).filter(Number.isFinite) : undefined,
    });
    return NextResponse.json({ items });
  } catch (e) {
    return NextResponse.json({ error: errMsg(e) }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const { member, error } = await requireMember("member", { allowKey: true });
  if (!member) return error;
  const { resource } = await params;
  if (!isResource(resource)) return NextResponse.json({ error: "Unknown resource." }, { status: 404 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  try {
    if (resource === "library") await ensureSchema();
    const item = await createRecord(resource, member.id, body);
    const def = RESOURCES[resource];
    const title = item ? String(item[def.titleCol]) : "";
    if (!(RESOURCES[resource].privateEntries && item?.visibility === "private"))
      await logActivity(member.id, "create", def.targetType, item?.id ?? null, `created ${def.targetType} “${title}”${viaSuffix(member)}`);
    return NextResponse.json({ item }, { status: 201 });
  } catch (e) {
    const status = e instanceof ValidationError ? 422 : 500;
    return NextResponse.json({ error: errMsg(e) }, { status });
  }
}
