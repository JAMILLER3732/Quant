import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import { VAULT_COOKIE, verifyVaultToken } from "@/lib/vault/token";

// Optimistic auth checks for page routes. API routes guard themselves
// (requireAdmin / requireMember) because they need JSON 401s, not redirects,
// and the vault layout re-validates the member against the database.
const VAULT_PUBLIC = new Set(["/vault/login", "/vault/join", "/vault/setup"]);

export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;

  if (path.startsWith("/vault")) {
    if (VAULT_PUBLIC.has(path)) return NextResponse.next();
    let ok = false;
    try {
      ok = !!(await verifyVaultToken(req.cookies.get(VAULT_COOKIE)?.value));
    } catch {
      ok = false;
    }
    if (!ok) {
      const url = new URL("/vault/login", req.url);
      if (path !== "/vault") url.searchParams.set("next", path + req.nextUrl.search);
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  if (path === "/admin/login") return NextResponse.next();

  const token = req.cookies.get(SESSION_COOKIE.name)?.value;
  const authenticated = await verifySessionToken(token);
  if (!authenticated) {
    const loginUrl = new URL("/admin/login", req.url);
    return NextResponse.redirect(loginUrl);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/vault", "/vault/:path*"],
};
