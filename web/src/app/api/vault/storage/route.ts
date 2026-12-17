import { NextResponse } from "next/server";
import { storageUsage } from "@/lib/vault/bars";
import { errMsg, requireMember } from "@/lib/vault/session";

// How much database space the vault uses, and what for.
export async function GET() {
  const { member, error } = await requireMember("viewer", { allowKey: true });
  if (!member) return error;
  try {
    return NextResponse.json(await storageUsage());
  } catch (e) {
    return NextResponse.json({ error: errMsg(e) }, { status: 500 });
  }
}
