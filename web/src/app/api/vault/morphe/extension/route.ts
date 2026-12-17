import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db/client";
import { newApiKey } from "@/lib/vault/apikeys";
import { errMsg, requireMember } from "@/lib/vault/session";

// POST → morphe-logger.zip, the browser extension ready to load (owner only,
// website session). Each download makes a fresh API key named "Morphe logger"
// and revokes the previous one, so only the newest copy can send data.
const KEY_NAME = "Morphe logger";
const FILES = ["manifest.json", "sw.js", "main.js", "bridge.js", "popup.html", "popup.js", "README.md"];

export async function POST(req: NextRequest) {
  const { member, error } = await requireMember("owner");
  if (!member) return error;
  try {
    const origin = req.nextUrl.origin;
    const dir = path.join(process.cwd(), "morphe-extension");
    const { key, prefix, hash } = newApiKey();
    const db = sql();
    await db.begin(async (tx) => {
      await tx`UPDATE vault_api_keys SET revoked_at = now() WHERE member_id = ${member.id} AND name = ${KEY_NAME} AND revoked_at IS NULL`;
      await tx`INSERT INTO vault_api_keys (member_id, name, prefix, key_hash) VALUES (${member.id}, ${KEY_NAME}, ${prefix}, ${hash})`;
    });
    const entries: { name: string; data: Buffer }[] = [];
    for (const f of FILES) {
      let text = await readFile(path.join(dir, f), "utf-8");
      if (f === "manifest.json") text = text.replace("__VAULT_ORIGIN__", origin);
      entries.push({ name: `morphe-logger/${f}`, data: Buffer.from(text, "utf-8") });
    }
    // On a Vercel preview, Vercel's own login sits in front of the site. When the project has "Protection Bypass
    // for Automation" switched on, Vercel provides this secret, and the extension sends it to get past that login.
    const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET || undefined;
    entries.push({ name: "morphe-logger/config.json", data: Buffer.from(JSON.stringify({ vault: origin, key, bypass }, null, 1), "utf-8") });
    return new NextResponse(new Uint8Array(zip(entries)), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="morphe-logger.zip"',
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return NextResponse.json({ error: errMsg(e) }, { status: 500 });
  }
}

/* ---------- minimal zip writer (stored, no compression) ---------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (const x of b) c = CRC_TABLE[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zip(entries: { name: string; data: Buffer }[]): Buffer {
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, "utf-8");
    const crc = crc32(e.data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6); // UTF-8 names
    lh.writeUInt16LE(0, 8);
    lh.writeUInt16LE(time, 10);
    lh.writeUInt16LE(date, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(e.data.length, 18);
    lh.writeUInt32LE(e.data.length, 22);
    lh.writeUInt16LE(name.length, 26);
    lh.writeUInt16LE(0, 28);
    locals.push(lh, name, e.data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(0, 10);
    ch.writeUInt16LE(time, 12);
    ch.writeUInt16LE(date, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(e.data.length, 20);
    ch.writeUInt32LE(e.data.length, 24);
    ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, name);
    offset += 30 + name.length + e.data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}
