import { NextRequest, NextResponse } from "next/server";
import { credentials, describe, HttpError } from "@/lib/terminal/feeds";
import { requireMember } from "@/lib/vault/session";

// Desk brief (BRF): the browser sends the snapshot the panels computed, and
// the linked AI explains it. The model only reads the numbers it is given.
const SYSTEM = `You are the desk brief of a futures research terminal for NQ and ES.
You are given a JSON snapshot the terminal computed (levels, regime studies, macro, calendar, session clock).
Explain what it says in plain, short sentences a trader can act on: where price is against the levels, what the regime studies suggest, what is scheduled.
Use only numbers that appear in the snapshot. Never invent prices. Never give personal financial advice or tell the reader to buy or sell; describe the read and its risks.
Keep it under 220 words unless the question asks for more. Use short paragraphs or bullets.`;

async function post(url: string, headers: Record<string, string>, body: unknown) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 45_000);
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new HttpError(r.status, j?.error?.message ?? `HTTP ${r.status}`);
    return j;
  } finally {
    clearTimeout(t);
  }
}

export async function POST(req: NextRequest) {
  const { member, error } = await requireMember("member");
  if (!member) return error;
  const b = await req.json().catch(() => ({}));
  const snapshot = JSON.stringify(b.snapshot ?? {}).slice(0, 14_000);
  const question = String(b.question ?? "Brief me on the desk right now.").slice(0, 1500);
  const history = (Array.isArray(b.history) ? b.history : []).slice(-6).map((m: { role: string; text: string }) => ({ role: m.role === "assistant" ? "assistant" : "user", text: String(m.text ?? "").slice(0, 3000) }));
  try {
    const claude = await credentials("claude");
    if (claude) {
      const messages = [...history.map((m: { role: string; text: string }) => ({ role: m.role, content: m.text })), { role: "user", content: `Snapshot:\n${snapshot}\n\nQuestion: ${question}` }];
      const j = await post("https://api.anthropic.com/v1/messages", { "x-api-key": claude.key, "anthropic-version": "2023-06-01" }, { model: claude.config.model || "claude-sonnet-5-5", max_tokens: 900, system: SYSTEM, messages });
      return NextResponse.json({ text: (j.content ?? []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("\n"), model: j.model ?? "Claude" });
    }
    const gem = await credentials("gemini");
    if (gem) {
      const contents = [...history.map((m: { role: string; text: string }) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.text }] })), { role: "user", parts: [{ text: `Snapshot:\n${snapshot}\n\nQuestion: ${question}` }] }];
      const j = await post("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent", { "x-goog-api-key": gem.key }, { systemInstruction: { parts: [{ text: SYSTEM }] }, contents });
      return NextResponse.json({ text: (j.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join(""), model: "Gemini" });
    }
    return NextResponse.json({ error: "Link Claude or Gemini in DATA to ask the desk in your own words." }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: describe(e) }, { status: 502 });
  }
}
