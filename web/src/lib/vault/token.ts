// Edge/proxy-safe session token helpers (no DB access here).
import { SignJWT, jwtVerify } from "jose";

export const VAULT_COOKIE = "vault_session";
export const VAULT_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

async function sha256(s: string): Promise<Uint8Array> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return new Uint8Array(buf);
}

// Prefer a dedicated VAULT_SECRET; fall back to one derived from
// ADMIN_PASSWORD so an existing deployment works without a new env var.
export async function vaultKey(): Promise<Uint8Array> {
  const secret = process.env.VAULT_SECRET || (process.env.ADMIN_PASSWORD ? `vault:${process.env.ADMIN_PASSWORD}` : "");
  if (!secret) throw new Error("Set VAULT_SECRET (or ADMIN_PASSWORD) to enable the research vault.");
  return sha256(secret);
}

export type VaultClaims = { sub: string; ep: number };

export async function signVaultToken(memberId: number, epoch: number): Promise<string> {
  return new SignJWT({ ep: epoch })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(memberId))
    .setIssuedAt()
    .setExpirationTime(`${VAULT_TTL_SECONDS}s`)
    .sign(await vaultKey());
}

export async function verifyVaultToken(token: string | undefined): Promise<VaultClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, await vaultKey());
    if (!payload.sub) return null;
    return { sub: payload.sub, ep: Number(payload.ep ?? 0) };
  } catch {
    return null;
  }
}
