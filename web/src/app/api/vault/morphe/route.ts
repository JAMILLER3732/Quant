import { NextRequest, NextResponse } from "next/server";
import { deleteLogDay, summary } from "@/lib/vault/morphe";
import { ValidationError } from "@/lib/vault/resources";
import { errMsg, requireMember } from "@/lib/vault/session";

// Morphe log overview (owner only, website session).
//   GET               → days, streams, sizes, when the extension last checked in
//   DELETE ?day=YYYY-MM-DD → remove that day's log
export async function GET() {
  const { member, error } = await requireMember("owner");
  if (!member) return error;
  try {
    return NextResponse.json(await summary());
  } catch (e) {
    return NextResponse.json({ error: errMsg(e) }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const { member, error } = await requireMember("owner");
  if (!member) return error;
  try {
    const day = req.nextUrl.searchParams.get("day") ?? "";
    const n = await deleteLogDay(day);
    // not written to the shared activity log: the Morphe log is private to the owner
    return NextResponse.json({ ok: true, deleted: n });
  } catch (e) {
    if (e instanceof ValidationError) return NextResponse.json({ error: e.message }, { status: 400 });
    return NextResponse.json({ error: errMsg(e) }, { status: 500 });
  }
}
