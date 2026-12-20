import { NextRequest, NextResponse } from "next/server";
import { INTERVALS, bars, cftc, dailyCloses, datasetBars, earnings, options, quotes, type Interval } from "@/lib/terminal/market";
import { describe } from "@/lib/terminal/feeds";
import { requireMember } from "@/lib/vault/session";

// Market data for the Terminal: bars, quotes, daily closes, option chains,
// COT positioning and earnings. ?kind=bars&sym=NQ&i=5m | kind=dataset&id=3
// | kind=quotes&s=AAPL,MSFT | kind=daily&s=XLK,XLF | kind=options&u=QQQ
// | kind=cftc&sym=NQ | kind=earnings&s=AAPL,MSFT
export const maxDuration = 60; // LSE exports queue one at a time per key
const SYM = /^[A-Za-z0-9^=.-]{1,12}$/;
const list = (v: string | null) => (v ?? "").split(",").map((s) => s.trim().toUpperCase()).filter((s) => SYM.test(s));

export async function GET(req: NextRequest) {
  const { member, error } = await requireMember("viewer");
  if (!member) return error;
  const p = req.nextUrl.searchParams;
  const kind = p.get("kind");
  try {
    switch (kind) {
      case "bars": {
        const sym = (p.get("sym") ?? "NQ").toUpperCase();
        const i = (p.get("i") ?? "5m") as Interval;
        if (!SYM.test(sym) || !(i in INTERVALS)) throw new Error("Bad symbol or interval.");
        return NextResponse.json(await bars(sym, i, p.get("r") ?? undefined));
      }
      case "dataset": {
        const id = Number(p.get("id"));
        if (!Number.isInteger(id) || id < 1) throw new Error("Bad dataset id.");
        const s = p.get("sym") ?? undefined;
        return NextResponse.json(await datasetBars(id, s && SYM.test(s) ? s : undefined));
      }
      case "quotes": return NextResponse.json({ quotes: await quotes(list(p.get("s"))) });
      case "daily": return NextResponse.json(await dailyCloses(list(p.get("s")), p.get("r") === "5y" ? "5y" : "2y"));
      case "options": return NextResponse.json(await options(p.get("u") ?? "QQQ"));
      case "cftc": return NextResponse.json(await cftc(p.get("sym") ?? "NQ"));
      case "earnings": return NextResponse.json(await earnings(list(p.get("s"))));
    }
    return NextResponse.json({ error: "Unknown kind." }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: describe(e) }, { status: 502 });
  }
}
