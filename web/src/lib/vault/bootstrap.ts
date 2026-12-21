import { readFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "@/lib/db/client";

// Creates the database tables on first use, so a fresh deployment works
// without running `npm run db:migrate` by hand. Runs the same schema.sql the
// migration script uses; every statement in it is IF NOT EXISTS, so it never
// touches existing data. next.config.ts ships schema.sql with the setup route.

const TABLES = [
  "vault_members", "vault_invites", "vault_config", "vault_strategies", "vault_entries",
  "vault_datasets", "vault_experiments", "vault_comments", "vault_activity", "vault_api_keys", "vault_bars", "vault_records",
  "vault_morphe_log", "vault_morphe_days", "vault_morphe_state", "vault_terminal_feeds", "vault_terminal_items", "vault_terminal_messages",
  "vault_library",
];

let ready: Promise<void> | null = null;

async function run() {
  // Run the schema if any vault table is missing (fresh database, or a table
  // added in a later version).
  const [{ missing }] = await sql()`
    SELECT count(*)::int AS missing FROM unnest(${TABLES}::text[]) AS t(name)
    WHERE to_regclass('public.' || t.name) IS NULL`;
  if (!missing) return;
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
