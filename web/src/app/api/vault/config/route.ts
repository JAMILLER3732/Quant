import { NextRequest, NextResponse } from "next/server";
import { getConfig, saveConfig } from "@/lib/vault/store";
import { errMsg, logActivity, requireMember } from "@/lib/vault/session";

export async function GET() {
  const { member, error } = await requireMember("viewer", { allowKey: true });
  if (!member) return error;
  return NextResponse.json({ config: await getConfig() });
}

export async function PUT(req: NextRequest) {
  const { member, error } = await requireMember("admin");
  if (!member) return error;
  const body = await req.json().catch(() => null);
  if (!body || typeof body.config !== "object") return NextResponse.json({ error: "Missing config." }, { status: 422 });
  if (JSON.stringify(body.config).length > 500_000) return NextResponse.json({ error: "Config too large." }, { status: 413 });
  try {
    const config = await saveConfig(body.config, member.id);
    await logActivity(member.id, "configure", "workspace", null, body.summary ? String(body.summary) : "updated workspace settings");
    return NextResponse.json({ config });
  } catch (e) {
    return NextResponse.json({ error: errMsg(e) }, { status: 500 });
  }
}
