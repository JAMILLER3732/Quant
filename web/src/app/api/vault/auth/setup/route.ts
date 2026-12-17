import { NextRequest, NextResponse } from "next/server";
import { createMember, memberCount, throttle, validateCredentials } from "@/lib/vault/store";
import { errMsg, logActivity, setSessionCookie } from "@/lib/vault/session";
import { ensureSchema } from "@/lib/vault/bootstrap";

// First-run bootstrap: creates the owner account. Only works while the vault
// has zero members, and only with the server-side setup key. Creates the
// database tables first if they don't exist yet.
function setupKey() {
  return process.env.VAULT_SETUP_KEY || process.env.ADMIN_PASSWORD || "";
}

export async function GET() {
  try {
    await ensureSchema();
    return NextResponse.json({ needsSetup: (await memberCount()) === 0, configured: !!setupKey() });
  } catch (e) {
    return NextResponse.json({ error: errMsg(e) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  if (!throttle(`setup:${ip}`, 10)) return NextResponse.json({ error: "Too many attempts. Try later." }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const key = setupKey();
  if (!key) return NextResponse.json({ error: "Set VAULT_SETUP_KEY (or ADMIN_PASSWORD) on the server first." }, { status: 503 });
  if (String(body.setupKey ?? "") !== key) return NextResponse.json({ error: "Setup key is incorrect." }, { status: 401 });
  try {
    await ensureSchema();
  } catch (e) {
    return NextResponse.json({ error: `Could not create the database tables: ${errMsg(e)}` }, { status: 500 });
  }
  if ((await memberCount()) > 0) return NextResponse.json({ error: "Vault is already initialized." }, { status: 409 });
  const username = String(body.username ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const invalid = validateCredentials(username, password);
  if (invalid) return NextResponse.json({ error: invalid }, { status: 422 });
  const m = await createMember({ username, password, displayName: String(body.display_name ?? "").slice(0, 60), role: "owner", invitedBy: null });
  await logActivity(m.id, "init", "vault", null, "initialized the vault");
  const res = NextResponse.json({ ok: true });
  await setSessionCookie(res, m.id, m.session_epoch);
  return res;
}
