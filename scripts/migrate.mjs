// Creates ReStocka's tables. Usage: npm run db:migrate  (reads .env.local if present)
// Prefers the direct (non-pooling) connection for schema changes.
import { readFileSync, readdirSync } from "node:fs";
import postgres from "postgres";

const raw = process.env.POSTGRES_URL_NON_POOLING ?? process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
// Drop extra parameters Vercel adds (e.g. supa=…); keep sslmode.
const url = (() => {
  try {
    const u = new URL(raw);
    for (const k of [...u.searchParams.keys()]) if (k !== "sslmode") u.searchParams.delete(k);
    return u.toString();
  } catch {
    return raw;
  }
})();
if (!raw) {
  console.error("No database URL. Set DATABASE_URL, or run `vercel env pull .env.local` after connecting Supabase.");
  process.exit(1);
}
const local = /localhost|127\.0\.0\.1/.test(url);
const sql = postgres(url, { ssl: local ? false : "require", max: 1, onnotice: () => {} });
const dir = new URL("../supabase/migrations/", import.meta.url);
for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
  await sql.unsafe(readFileSync(new URL(f, dir), "utf8"));
  console.log("applied", f);
}
const tables = await sql`select table_name from information_schema.tables where table_schema = 'public' order by 1`;
console.log("tables:", tables.map((t) => t.table_name).join(", "));
await sql.end();
