import { NextRequest, NextResponse } from "next/server";
import { bearerKey } from "@/lib/vault/apikeys";
import { ensureSchema } from "@/lib/vault/bootstrap";
import { handleMcpBody } from "@/lib/vault/mcp";
import { errMsg, memberFromApiKey } from "@/lib/vault/session";
import { throttle } from "@/lib/vault/store";

// MCP endpoint for Claude Code / Claude Desktop. Auth: "Authorization: Bearer
// vk_…" with a personal API key from Settings → API keys. Session cookies are
// not accepted here.

function unauthorized(message: string) {
  return NextResponse.json(
    { jsonrpc: "2.0", id: null, error: { code: -32001, message } },
    { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="research-vault"' } }
  );
}

export async function POST(req: NextRequest) {
  const key = bearerKey(req.headers.get("authorization"));
  if (!key) return unauthorized("Missing API key. Create one in the vault under Settings → API keys and send it as “Authorization: Bearer vk_…”.");
  if (!throttle(`mcp:${key.slice(0, 12)}`, 600, 60_000)) return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  try {
    await ensureSchema();
    const member = await memberFromApiKey(key);
    if (!member) return unauthorized("Invalid or revoked API key.");
    const body = await req.json().catch(() => undefined);
    if (body === undefined)
      return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
    const reply = await handleMcpBody(body, { member, origin: req.nextUrl.origin });
    if (reply === null) return new NextResponse(null, { status: 202 });
    return NextResponse.json(reply);
  } catch (e) {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: errMsg(e) } }, { status: 500 });
  }
}

// Stateless server: no server-initiated stream and no sessions to end.
export function GET() {
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}
export function DELETE() {
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}
