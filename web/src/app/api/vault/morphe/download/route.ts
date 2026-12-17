import { NextRequest, NextResponse } from "next/server";
import { dayFiles, streamBodies, tarHeader } from "@/lib/vault/morphe";
import { errMsg, requireMember } from "@/lib/vault/session";

// Download the Morphe log (owner only, website session). Streamed, so size is not capped.
//   ?day=YYYY-MM-DD&stream=wave → wave.jsonl.gz, the same format the PC logger wrote
//   ?day=YYYY-MM-DD             → morphe-YYYY-MM-DD.tar holding every stream's .jsonl.gz
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const { member, error } = await requireMember("owner");
  if (!member) return error;
  const sp = req.nextUrl.searchParams;
  const day = sp.get("day") ?? "";
  const stream = sp.get("stream") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || (stream && !/^[a-z0-9_]{1,80}$/.test(stream)))
    return NextResponse.json({ error: "Use ?day=YYYY-MM-DD and optionally &stream=name." }, { status: 400 });
  try {
    const files = await dayFiles(day, stream || undefined);
    if (!files.length) return NextResponse.json({ error: "Nothing logged for that day." }, { status: 404 });
    const now = Date.now();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for (const f of files) {
            if (!stream) controller.enqueue(tarHeader(`${day}/${f.stream}.jsonl.gz`, f.bytes, now));
            let written = 0;
            for await (const b of streamBodies(day, f.stream, f.maxId)) {
              // a row saved while the sizes were being read can land below maxId: leave it out
              // of the tar rather than overrun the size its header already promised
              if (!stream && written + b.length > f.bytes) continue;
              controller.enqueue(b);
              written += b.length;
            }
            if (!stream) {
              // a row removed mid-download would leave the tar short: pad so the archive stays readable
              if (written < f.bytes) controller.enqueue(Buffer.alloc(f.bytes - written, 0));
              const pad = (512 - (f.bytes % 512)) % 512;
              if (pad) controller.enqueue(Buffer.alloc(pad, 0));
            }
          }
          if (!stream) controller.enqueue(Buffer.alloc(1024, 0));
          controller.close();
        } catch (e) {
          controller.error(e);
        }
      },
    });
    const name = stream ? `${stream}.jsonl.gz` : `morphe-${day}.tar`;
    return new NextResponse(body, {
      headers: {
        "Content-Type": stream ? "application/gzip" : "application/x-tar",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return NextResponse.json({ error: errMsg(e) }, { status: 500 });
  }
}
