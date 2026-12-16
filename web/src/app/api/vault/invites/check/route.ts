import { NextRequest, NextResponse } from "next/server";
import { findUsableInvite, throttle } from "@/lib/vault/store";

export async function GET(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  if (!throttle(`check:${ip}`, 30)) return NextResponse.json({ valid: false, reason: "Too many attempts." }, { status: 429 });
  const code = req.nextUrl.searchParams.get("code") ?? "";
  const { invite, reason } = await findUsableInvite(code);
  return NextResponse.json({ valid: !!invite, role: invite?.role ?? null, reason });
}
