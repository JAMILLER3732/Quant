import { NextRequest, NextResponse } from "next/server";
import { deleteFeed, saveFeed, statuses } from "@/lib/terminal/feeds";
import { errMsg, logActivity, requireMember } from "@/lib/vault/session";

// Terminal data connections. Everyone signed in sees what is linked (never a
// key); owners and admins link, change and remove feeds.

export async function GET() {
  const { member, error } = await requireMember("viewer");
  if (!member) return error;
  try {
    return NextResponse.json({ feeds: await statuses(), canEdit: member.role === "owner" || member.role === "admin" });
  } catch (e) {
    return NextResponse.json({ error: errMsg(e) }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const { member, error } = await requireMember("admin");
  if (!member) return error;
  const body = await req.json().catch(() => ({}));
  try {
    const values: Record<string, string> = {};
    for (const [k, v] of Object.entries(body.values ?? {})) if (typeof v === "string") values[k] = v;
    const slug = await saveFeed(member.id, {
      slug: typeof body.slug === "string" ? body.slug : undefined,
      provider: String(body.provider ?? ""),
      values,
      enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
    });
    await logActivity(member.id, "update", "feed", null, `updated the ${String(body.provider)} data connection`);
    return NextResponse.json({ slug, feeds: await statuses() });
  } catch (e) {
    return NextResponse.json({ error: errMsg(e) }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const { member, error } = await requireMember("admin");
  if (!member) return error;
  const slug = req.nextUrl.searchParams.get("slug") ?? "";
  try {
    await deleteFeed(slug);
    await logActivity(member.id, "delete", "feed", null, `removed the ${slug} data connection`);
    return NextResponse.json({ feeds: await statuses() });
  } catch (e) {
    return NextResponse.json({ error: errMsg(e) }, { status: 400 });
  }
}
