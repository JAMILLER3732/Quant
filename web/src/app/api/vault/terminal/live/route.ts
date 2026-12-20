import { NextRequest, NextResponse } from "next/server";
import { live } from "@/lib/terminal/feeds";
import { requireMember } from "@/lib/vault/session";

// Live data for the Terminal's functions: ?slugs=treasury,effr,ofr
export async function GET(req: NextRequest) {
  const { member, error } = await requireMember("viewer");
  if (!member) return error;
  const slugs = (req.nextUrl.searchParams.get("slugs") ?? "").split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9-]{1,60}$/.test(s)).slice(0, 8);
  const results = await Promise.all(slugs.map((s) => live(s)));
  return NextResponse.json({ results: Object.fromEntries(results.map((r) => [r.slug, r])) });
}
