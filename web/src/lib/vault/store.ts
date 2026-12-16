import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { sql } from "@/lib/db/client";
import { mergeConfig, type WorkspaceConfig } from "./config";
import type { Role } from "./session";

export async function getConfig(): Promise<WorkspaceConfig> {
  const rows = await sql()`SELECT value FROM vault_config WHERE key = 'workspace'`;
  return mergeConfig((rows[0]?.value as Partial<WorkspaceConfig>) ?? null);
}

export async function saveConfig(value: WorkspaceConfig, memberId: number): Promise<WorkspaceConfig> {
  const merged = mergeConfig(value);
  await sql()`
    INSERT INTO vault_config (key, value, updated_by, updated_at)
    VALUES ('workspace', ${sql().json(merged as never)}, ${memberId}, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()
  `;
  return merged;
}

export const USERNAME_RE = /^[a-z0-9][a-z0-9_.-]{1,23}$/;

export function validateCredentials(username: string, password: string): string | null {
  if (!USERNAME_RE.test(username)) return "Username: 2–24 chars, lowercase letters, digits, . _ -";
  if (password.length < 8) return "Password must be at least 8 characters.";
  if (password.length > 200) return "Password is too long.";
  return null;
}

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 11);
}

export async function checkPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash);
}

export async function memberCount(): Promise<number> {
  const rows = await sql()`SELECT count(*)::int AS n FROM vault_members`;
  return rows[0].n;
}

const PALETTE = ["#7aa2f7", "#bb9af7", "#9ece6a", "#e0af68", "#f7768e", "#2ac3de", "#ff9e64", "#73daca"];

export async function createMember(opts: {
  username: string;
  password: string;
  displayName: string;
  role: Role;
  invitedBy: number | null;
}) {
  const hash = await hashPassword(opts.password);
  const color = PALETTE[Math.floor(Math.random() * PALETTE.length)];
  const rows = await sql()`
    INSERT INTO vault_members (username, display_name, password_hash, role, avatar_color, invited_by)
    VALUES (${opts.username}, ${opts.displayName}, ${hash}, ${opts.role}, ${color}, ${opts.invitedBy})
    RETURNING id, session_epoch
  `;
  return rows[0] as { id: number; session_epoch: number };
}

export function newInviteCode(): string {
  // 15 random bytes -> 24 chars of base32-ish, grouped for readability
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(16);
  let s = "";
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return `VLT-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}`;
}

export type InviteRow = {
  id: number;
  code: string;
  role: Role;
  note: string;
  max_uses: number;
  uses: number;
  expires_at: string | null;
  revoked: boolean;
  created_at: string;
  created_by_name: string | null;
};

export async function findUsableInvite(code: string) {
  const rows = await sql()`
    SELECT id, role, max_uses, uses, expires_at, revoked FROM vault_invites
    WHERE code = ${code.trim().toUpperCase()} LIMIT 1
  `;
  const inv = rows[0];
  if (!inv) return { invite: null, reason: "Invite code not found." };
  if (inv.revoked) return { invite: null, reason: "This invite has been revoked." };
  if (inv.expires_at && new Date(inv.expires_at) < new Date()) return { invite: null, reason: "This invite has expired." };
  if (inv.uses >= inv.max_uses) return { invite: null, reason: "This invite has already been used." };
  return { invite: inv as { id: number; role: Role }, reason: null };
}

// Naive in-memory throttle for auth endpoints (per server instance).
const attempts = new Map<string, { n: number; reset: number }>();
export function throttle(key: string, max = 10, windowMs = 10 * 60_000): boolean {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || a.reset < now) {
    attempts.set(key, { n: 1, reset: now + windowMs });
    return true;
  }
  a.n++;
  return a.n <= max;
}
