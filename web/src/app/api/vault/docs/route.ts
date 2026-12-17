import { NextRequest, NextResponse } from "next/server";
import { API_DOCS } from "@/lib/vault/apidocs";
import { MCP_TOOL_DOCS } from "@/lib/vault/mcp";

// The vault manual as plain Markdown, readable by any AI or person without a
// login (it describes the API only, no research data).
export function GET(req: NextRequest) {
  const md = API_DOCS(req.nextUrl.origin, MCP_TOOL_DOCS);
  if (req.nextUrl.searchParams.get("format") === "json") return NextResponse.json({ markdown: md });
  return new NextResponse(md, { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "public, max-age=300" } });
}
