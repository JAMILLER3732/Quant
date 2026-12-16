import { readFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "@/lib/db/client";

// Creates the database tables on first use, so a fresh deployment works
// without running `npm run db:migrate` by hand. Runs the same schema.sql the
// migration script uses; every statement in it is IF NOT EXISTS, so it never
// touches existing data. next.config.ts ships schema.sql with the setup route.

let ready: Promise<void> | null = null;

async function run() {
  const [{ t }] = await sql()`SELECT to_regclass('public.vault_members')::text AS t`;
  if (t) return;
  const schema = await readFile(path.join(process.cwd(), "src", "lib", "db", "schema.sql"), "utf-8");
  await sql().unsafe(schema);
}

export function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = run().catch((e) => {
      ready = null; // retry on the next request
      throw e;
    });
  }
  return ready;
}
