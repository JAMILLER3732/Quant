import { NextRequest, NextResponse } from "next/server";
import { live, statuses, summary } from "@/lib/terminal/feeds";
import { errMsg, requireMember } from "@/lib/vault/session";

export async function POST(req: NextRequest) {
  const { member, error } = await requireMember("admin");
  if (!member) return error;
  const body = await req.json().catch(() => ({}));
  const slug = String(body.slug ?? "");
  try {
    const r = await live(slug, { fresh: true, record: true });
    const feeds = await statuses();
    const provider = feeds.find((f) => f.slug === slug)?.provider ?? slug;
    return NextResponse.json(r.ok ? { ok: true, detail: summary(provider, r.data), feeds } : { ok: false, detail: r.error, feeds });
  } catch (e) {
    return NextResponse.json({ ok: false, detail: errMsg(e) }, { status: 500 });
  }
}
