import { createHash, randomBytes } from "node:crypto";

// Personal API keys. A key is "vk_" + 32 random base64url characters; only its
// SHA-256 hash is stored (the key has enough entropy that a fast hash is safe).

export const KEY_PREFIX = "vk_";
export const MAX_KEYS_PER_MEMBER = 10;

export function newApiKey(): { key: string; prefix: string; hash: string } {
  const key = KEY_PREFIX + randomBytes(24).toString("base64url");
  return { key, prefix: key.slice(0, 10), hash: hashApiKey(key) };
}

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** "Bearer vk_…" -> "vk_…", or null if the header doesn't carry a vault key. */
export function bearerKey(header: string | null | undefined): string | null {
  const m = /^Bearer\s+(vk_[A-Za-z0-9_-]{20,64})\s*$/.exec(header ?? "");
  return m ? m[1] : null;
}
