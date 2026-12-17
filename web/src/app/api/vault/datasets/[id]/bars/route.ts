import { NextRequest, NextResponse } from "next/server";
import { barsToCsv, dataSummary, datasetExists, deleteBars, queryBars, readUpload, storeBars } from "@/lib/vault/bars";
import { ValidationError } from "@/lib/vault/resources";
import { atLeast, errMsg, logActivity, requireMember, viaSuffix } from "@/lib/vault/session";

// Market data (OHLCV bars) stored under a dataset.
//   GET    ?summary=1                       → symbols, bar counts and time range
//   GET    ?symbol=ES&from=&to=&limit=&order=asc|desc&format=json|csv → bars
//   POST   JSON {symbol, timezone?, bars:[…]} or {symbol, timezone?, csv:"…"},
//          or a text/csv body with ?symbol=ES&timezone=America/Chicago
//   DELETE ?symbol=&from=&to=  (website only; dataset owner or admin)

type Ctx = { params: Promise<{ id: string }> };

async function dataset(params: Ctx["params"]) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return null;
  return datasetExists(id);
}

function fail(e: unknown) {
  if (e instanceof ValidationError) return NextResponse.json({ error: e.message }, { status: 400 });
  return NextResponse.json({ error: errMsg(e) }, { status: 500 });
}

export async function GET(req: NextRequest, { params }: Ctx) {
  const { member, error } = await requireMember("viewer", { allowKey: true });
  if (!member) return error;
  try {
    const ds = await dataset(params);
    if (!ds) return NextResponse.json({ error: "Dataset not found." }, { status: 404 });
    const sp = req.nextUrl.searchParams;
    if (sp.get("summary") === "1") return NextResponse.json({ dataset: { id: ds.id, name: ds.name }, ...(await dataSummary(ds.id)) });
    const r = await queryBars(ds.id, {
      symbol: sp.get("symbol") ?? undefined,
      from: sp.get("from") ?? undefined,
      to: sp.get("to") ?? undefined,
      limit: Number(sp.get("limit")) || undefined,
      order: sp.get("order") === "desc" ? "desc" : "asc",
    });
    if (sp.get("format") === "csv")
      return new NextResponse(barsToCsv(r.bars), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${ds.name.replace(/[^\w.-]+/g, "_")}_${r.symbol ?? "bars"}.csv"`,
          ...(r.next ? { "X-Truncated": "1", "X-Next": new URLSearchParams(r.next).toString() } : {}),
        },
      });
    return NextResponse.json({ dataset: { id: ds.id, name: ds.name }, ...r });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const { member, error } = await requireMember("member", { allowKey: true });
  if (!member) return error;
  try {
    const ds = await dataset(params);
    if (!ds) return NextResponse.json({ error: "Dataset not found." }, { status: 404 });
    const sp = req.nextUrl.searchParams;
    const type = req.headers.get("content-type") ?? "";
    let input: Record<string, unknown>;
    if (type.includes("json")) {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== "object" || Array.isArray(body))
        return NextResponse.json({ error: "Body must be a JSON object: {symbol, bars} or {symbol, csv}." }, { status: 400 });
      input = body as Record<string, unknown>;
    } else input = { csv: await req.text() };
    input.symbol ??= sp.get("symbol") ?? undefined;
    input.timezone ??= sp.get("timezone") ?? undefined;
    const { symbol, bars, errors } = readUpload(input, ds.timezone);
    const r = await storeBars(ds.id, symbol, bars);
    await logActivity(member.id, "update", "dataset", ds.id, `stored ${r.stored.toLocaleString("en-US")} ${symbol} bars in “${ds.name}”${viaSuffix(member)}`);
    return NextResponse.json({ ok: true, symbol, ...r, skipped: errors });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { member, error } = await requireMember("member");
  if (!member) return error;
  try {
    const ds = await dataset(params);
    if (!ds) return NextResponse.json({ error: "Dataset not found." }, { status: 404 });
    if (ds.created_by !== member.id && !atLeast(member.role, "admin"))
      return NextResponse.json({ error: "Only the dataset's creator or an admin can delete its bars." }, { status: 403 });
    const sp = req.nextUrl.searchParams;
    const n = await deleteBars(ds.id, { symbol: sp.get("symbol") ?? undefined, from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined });
    await logActivity(member.id, "delete", "dataset", ds.id, `deleted ${n.toLocaleString("en-US")} bars from “${ds.name}”`);
    return NextResponse.json({ ok: true, deleted: n });
  } catch (e) {
    return fail(e);
  }
}
