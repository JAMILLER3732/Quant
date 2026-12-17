import { NextRequest, NextResponse } from "next/server";
import { datasetExists, deleteRecords, queryRecords, readRecordUpload, recordsToCsv, recordSummary, storeRecords } from "@/lib/vault/bars";
import { ValidationError } from "@/lib/vault/resources";
import { atLeast, errMsg, logActivity, requireMember, viaSuffix } from "@/lib/vault/session";

// Event-level market data (trades, quotes, MBP, MBO, other) stored under a dataset.
//   GET    ?summary=1 → symbols, record counts, time range, field names
//   GET    ?symbol=&from=&to=&limit=&format=json|csv (page on with next.from + next.after_seq)
//   POST   JSON {symbol, timezone?, records:[{ts_event, …}]} or {symbol, csv}, or a text/csv body
//   DELETE ?symbol=&from=&to=  (website only; dataset owner or admin)

type Ctx = { params: Promise<{ id: string }> };

async function dataset(params: Ctx["params"]) {
  const id = Number((await params).id);
  return Number.isInteger(id) && id > 0 ? datasetExists(id) : null;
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
    if (sp.get("summary") === "1") return NextResponse.json({ dataset: { id: ds.id, name: ds.name, data_kind: ds.data_kind }, records: await recordSummary(ds.id) });
    const r = await queryRecords(ds.id, {
      symbol: sp.get("symbol") ?? undefined,
      from: sp.get("from") ?? undefined,
      to: sp.get("to") ?? undefined,
      limit: Number(sp.get("limit")) || undefined,
      after_seq: sp.get("after_seq") !== null && sp.get("after_seq") !== "" ? Number(sp.get("after_seq")) : undefined,
    });
    if (sp.get("format") === "csv")
      return new NextResponse(recordsToCsv(r.records), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${ds.name.replace(/[^\w.-]+/g, "_")}_${r.symbol ?? "records"}.csv"`,
          ...(r.next ? { "X-Truncated": "1", "X-Next": new URLSearchParams(r.next).toString() } : {}),
        },
      });
    return NextResponse.json({ dataset: { id: ds.id, name: ds.name, data_kind: ds.data_kind }, ...r });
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
    let input: Record<string, unknown>;
    if ((req.headers.get("content-type") ?? "").includes("json")) {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== "object" || Array.isArray(body))
        return NextResponse.json({ error: "Body must be a JSON object: {symbol, records} or {symbol, csv}." }, { status: 400 });
      input = body as Record<string, unknown>;
    } else input = { csv: await req.text() };
    input.symbol ??= sp.get("symbol") ?? undefined;
    input.timezone ??= sp.get("timezone") ?? undefined;
    const { symbol, records, errors } = readRecordUpload(input, ds.timezone);
    const r = await storeRecords(ds.id, symbol, records);
    await logActivity(member.id, "update", "dataset", ds.id, `stored ${r.stored.toLocaleString("en-US")} ${symbol} records in “${ds.name}”${viaSuffix(member)}`);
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
      return NextResponse.json({ error: "Only the dataset's creator or an admin can delete its data." }, { status: 403 });
    const sp = req.nextUrl.searchParams;
    const n = await deleteRecords(ds.id, { symbol: sp.get("symbol") ?? undefined, from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined });
    await logActivity(member.id, "delete", "dataset", ds.id, `deleted ${n.toLocaleString("en-US")} records from “${ds.name}”`);
    return NextResponse.json({ ok: true, deleted: n });
  } catch (e) {
    return fail(e);
  }
}
