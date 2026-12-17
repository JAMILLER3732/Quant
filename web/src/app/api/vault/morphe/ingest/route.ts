import { gunzipSync } from "node:zlib";
import { NextRequest, NextResponse } from "next/server";
import { readRecs, storeRecs, touchState } from "@/lib/vault/morphe";
import { ValidationError } from "@/lib/vault/resources";
import { errMsg, requireMember } from "@/lib/vault/session";

// The Morphe logger extension posts here (owner's API key only). Body: JSON
// {recs: [{stream, t, line, url_key?, src?, status?}], info?}, gzip-compressed
// when the X-Body-Encoding header says "gzip". An empty recs list is a heartbeat.
export const maxDuration = 60;
const MAX_UNZIPPED = 64 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const { member, error } = await requireMember("owner", { allowKey: true });
  if (!member) return error;
  try {
    let buf = Buffer.from(await req.arrayBuffer());
    if (req.headers.get("x-body-encoding") === "gzip") {
      try {
        buf = gunzipSync(buf, { maxOutputLength: MAX_UNZIPPED });
      } catch {
        throw new ValidationError(`Body isn't valid gzip, or unzips to more than ${MAX_UNZIPPED / 1024 / 1024} MB.`);
      }
    }
    const input = JSON.parse(buf.toString("utf-8"));
    const recs = readRecs(input);
    const r = await storeRecs(recs);
    const info = input && typeof input.info === "object" && !Array.isArray(input.info) ? input.info : {};
    await touchState({ ...info, last_result: r, via: member.via?.keyName ?? "website" });
    return NextResponse.json({ ok: !r.refused, ...r }, { status: r.refused ? 507 : 200 });
  } catch (e) {
    const bad = e instanceof ValidationError || e instanceof SyntaxError;
    return NextResponse.json({ error: errMsg(e) }, { status: bad ? 400 : 500 });
  }
}
