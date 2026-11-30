import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { buildSeed } from "./seed";
import type { DbState } from "./types";

/**
 * Postgres (Supabase) persistence for the app state.
 *
 * The business logic in store.ts works on an in-memory DbState. Each request:
 *   1. makes sure this server's copy is current (one tiny `select version` query),
 *   2. runs the logic synchronously,
 *   3. writes back only the rows that changed, in a transaction that holds an advisory lock,
 *      so two servers can never sell the same last loaf twice.
 *
 * With no DATABASE_URL / POSTGRES_URL set, everything stays in memory (local development).
 */

/**
 * Vercel's Supabase integration adds extra query parameters (e.g. `supa=base-pooler.x`) that the
 * Postgres driver would send to the server as settings and fail on. Keep only sslmode.
 */
export function cleanDbUrl(raw: string | undefined) {
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    for (const k of [...u.searchParams.keys()]) if (k !== "sslmode") u.searchParams.delete(k);
    return u.toString();
  } catch {
    return raw;
  }
}

const DB_URL = cleanDbUrl(process.env.DATABASE_URL ?? process.env.POSTGRES_URL);
export const usingDatabase = !!DB_URL;

const LOCK_KEY = 724_3001; // pg_advisory_xact_lock id for ReStocka writes

type Types = { bigint: number };
type Sql = postgres.Sql<Types>;
type Tx = postgres.TransactionSql<Types>;

const g = globalThis as unknown as {
  __restocka?: DbState;
  __restockaSql?: Sql;
  __restockaVersion?: number | null;
  __restockaQueue?: Promise<unknown>;
  __restockaSchemaReady?: boolean;
};

/**
 * Apply any migration in supabase/migrations that this database hasn't had yet (once per server
 * start, under the write lock). Applied files are recorded in restocka_migrations. Migrations are
 * written to be safe to re-run, so a database created before this table existed is fine.
 */
async function ensureSchema() {
  if (g.__restockaSchemaReady) return;
  const dir = path.join(process.cwd(), "supabase", "migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const db = sql();
  const [{ ready }] = await db`select to_regclass('public.restocka_migrations') is not null as ready`;
  if (ready) {
    const done = new Set((await db`select name from restocka_migrations`).map((r) => r.name as string));
    if (files.every((f) => done.has(f))) {
      g.__restockaSchemaReady = true;
      return;
    }
  }
  await db.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${LOCK_KEY})`;
    await tx`create table if not exists restocka_migrations (name text primary key, applied_at timestamptz not null default now())`;
    await tx`alter table restocka_migrations enable row level security`;
    const done = new Set((await tx`select name from restocka_migrations`).map((r) => r.name as string));
    for (const f of files) {
      if (done.has(f)) continue;
      await tx.unsafe(readFileSync(path.join(dir, f), "utf8"));
      await tx`insert into restocka_migrations (name) values (${f})`;
      console.log(`[db] applied ${f}`);
    }
  });
  g.__restockaVersion = null; // reload state in case columns changed
  g.__restockaSchemaReady = true;
}

function sql(): Sql {
  if (!g.__restockaSql) {
    const local = /localhost|127\.0\.0\.1/.test(DB_URL!);
    g.__restockaSql = postgres(DB_URL!, {
      // Supabase's pooler (transaction mode) does not support prepared statements.
      prepare: false,
      ssl: local ? false : "require",
      max: 3,
      idle_timeout: 20,
      transform: { ...postgres.camel, undefined: null },
      types: {
        // bigint columns hold epoch-ms timestamps and counters; read them back as numbers.
        bigint: { to: 20, from: [20], serialize: (x: number) => String(Math.round(x)), parse: (x: string) => Number(x) },
      },
    });
  }
  return g.__restockaSql;
}

// ---------------------------------------------------------------- table map

interface TableDef {
  name: string;
  pk: string; // camelCase key of the primary key
  cols: string[]; // camelCase column names
  get: (s: DbState) => object[];
  set: (s: DbState, rows: object[]) => void;
}

const T = (name: string, pk: string, cols: string[], key: keyof DbState): TableDef => ({
  name,
  pk,
  cols,
  get: (s) => s[key] as object[],
  set: (s, rows) => ((s as unknown as Record<string, object[]>)[key] = rows),
});

/** Parents first (insert order). Deletes run in reverse. */
const TABLES: TableDef[] = [
  T("suppliers", "id", ["id", "name", "owner", "type", "zone", "lat", "lng", "verified", "rating", "channel"], "suppliers"),
  T("buyers", "id", ["id", "name", "kind", "zone", "lat", "lng", "noShows"], "buyers"),
  T("users", "id", ["id", "phone", "email", "name", "role", "supplierId", "buyerId", "createdAt", "demo"], "users"),
  T("sessions", "tokenHash", ["tokenHash", "userId", "createdAt", "expiresAt"], "sessions"),
  T("otps", "phone", ["phone", "codeHash", "expiresAt", "attempts", "sentAt"], "otps"),
  T("batches", "id", ["id", "supplierId", "item", "category", "qty", "qtyRemaining", "unit", "unitKg", "originalPrice", "listedAt", "deadline", "pickupStart", "storage", "condition", "containsMeat", "cookedAt", "photo", "emoji", "terminal", "tier2OfferedAt", "spoilageLogged", "recovery", "source"], "batches"),
  T("reservations", "id", ["id", "batchId", "buyerId", "qty", "unitPrice", "amount", "platformFee", "tier", "status", "createdAt", "holdExpiresAt", "paidAt", "collectedAt", "collectedQty", "pickupCode", "paymentRef", "failedAttempts"], "reservations"),
  T("batch_events", "id", ["id", "batchId", "supplierId", "category", "type", "qty", "kg", "valueNgn", "tier", "actor", "at"], "events"),
  T("standing_orders", "id", ["id", "buyerId", "categories", "maxKgPerWeek", "maxDistanceKm", "acceptsMeat", "active"], "standingOrders"),
  T("production", "id", ["id", "supplierId", "sku", "date", "produced", "surplus", "unitCost", "unitPrice"], "production"),
  T("demand_signals", "id", ["id", "kind", "term", "category", "batchId", "supplierId", "results", "zone", "lat", "lng", "actor", "at"], "signals"),
];

const snake = (c: string) => c.replace(/([A-Z])/g, "_$1").toLowerCase();
const keyOf = (t: TableDef, row: object) => String((row as Record<string, unknown>)[t.pk]);

/** Postgres returns null for empty optional columns; the app uses "absent". */
function stripNulls<R extends object>(row: R): R {
  for (const k of Object.keys(row)) if ((row as Record<string, unknown>)[k] === null) delete (row as Record<string, unknown>)[k];
  return row;
}

/** Production rows have no id in the app model; derive a stable one. */
function withProductionIds(s: DbState) {
  for (const p of s.production as (DbState["production"][number] & { id?: string })[]) p.id ??= `${p.supplierId}|${p.sku}|${p.date}`;
}

// ---------------------------------------------------------------- load / save

type Fingerprint = { tables: Map<string, Map<string, string>>; meta: string };

function fingerprint(s: DbState): Fingerprint {
  withProductionIds(s);
  const tables = new Map<string, Map<string, string>>();
  for (const t of TABLES) tables.set(t.name, new Map(t.get(s).map((r) => [keyOf(t, r), JSON.stringify(r)])));
  return { tables, meta: JSON.stringify([s.offsetMs, s.nextEventId, s.log]) };
}

function changed(before: Fingerprint, s: DbState) {
  const after = fingerprint(s);
  if (after.meta !== before.meta) return true;
  for (const t of TABLES) {
    const a = after.tables.get(t.name)!;
    const b = before.tables.get(t.name)!;
    if (a.size !== b.size) return true;
    for (const [k, v] of a) if (b.get(k) !== v) return true;
  }
  return false;
}

async function load(db: Sql | Tx): Promise<{ state: DbState; version: number } | null> {
  const [meta] = await db`select version, offset_ms, next_event_id, log from restocka_meta where id = 1`;
  if (!meta) return null;
  const s = { offsetMs: meta.offsetMs, nextEventId: meta.nextEventId, log: meta.log } as unknown as DbState;
  const results = await Promise.all(TABLES.map((t) => db`select * from ${db(t.name)}`));
  TABLES.forEach((t, i) => t.set(s, (results[i] as unknown as object[]).map((r) => stripNulls({ ...r }))));
  // Keep the event ledger in time order, as the in-memory model does.
  s.events.sort((a, b) => a.id - b.id);
  return { state: s, version: Number(meta.version) };
}

async function save(tx: Tx, before: Fingerprint, s: DbState) {
  const after = fingerprint(s);
  // Deletes: children before parents.
  for (const t of [...TABLES].reverse()) {
    const a = after.tables.get(t.name)!;
    const gone = [...before.tables.get(t.name)!.keys()].filter((k) => !a.has(k));
    for (let i = 0; i < gone.length; i += 500) await tx`delete from ${tx(t.name)} where ${tx(snake(t.pk))} in ${tx(gone.slice(i, i + 500))}`;
  }
  // Upserts: parents before children, only rows that are new or changed.
  for (const t of TABLES) {
    const b = before.tables.get(t.name)!;
    const rows = t.get(s).filter((r) => b.get(keyOf(t, r)) !== JSON.stringify(r));
    if (!rows.length) continue;
    const update = t.cols.filter((c) => c !== t.pk).map((c) => `${snake(c)} = excluded.${snake(c)}`).join(", ");
    const chunk = Math.max(1, Math.floor(30000 / t.cols.length));
    for (let i = 0; i < rows.length; i += chunk) {
      const part = rows.slice(i, i + chunk) as Record<string, unknown>[];
      await tx`insert into ${tx(t.name)} ${tx(part, t.cols)} on conflict (${tx(snake(t.pk))}) do update set ${tx.unsafe(update)}`;
    }
  }
  await tx`update restocka_meta set offset_ms = ${s.offsetMs}, next_event_id = ${s.nextEventId}, log = ${tx.json(s.log as unknown as postgres.JSONValue)}, version = version + 1 where id = 1`;
}

/** Fresh database: create the meta row and seed the demo data. Runs under the write lock. */
async function seed(tx: Tx): Promise<{ state: DbState; version: number }> {
  const s = buildSeed();
  const empty: Fingerprint = { tables: new Map(TABLES.map((t) => [t.name, new Map()])), meta: "" };
  await tx`insert into restocka_meta (id, version) values (1, 0) on conflict (id) do nothing`;
  await save(tx, empty, s);
  return { state: s, version: 1 };
}

// ---------------------------------------------------------------- request wrapper

/** Errors that should still save what happened (e.g. a wrong pickup code counts as an attempt). */
const keepsChanges = (e: unknown) => !!(e as { keepChanges?: boolean })?.keepChanges;

class Stale extends Error {}

/** Serialise work inside this server so the shared in-memory copy is never used by two requests at once. */
function serial<R>(work: () => Promise<R>): Promise<R> {
  const run = (g.__restockaQueue ?? Promise.resolve()).then(work, work);
  g.__restockaQueue = run.catch(() => undefined);
  return run;
}

/**
 * Run `fn` against the current state.
 * `write: true` takes the database lock first (use for anything that changes data).
 * Reads that happen to change data (time-based sweeps) are saved too.
 */
export function withState<R>(fn: () => R, opts: { write?: boolean } = {}): Promise<R> {
  if (!usingDatabase) {
    return Promise.resolve().then(fn);
  }
  return serial(async () => {
    await ensureSchema();
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        return opts.write ? await writePath(fn) : await readPath(fn);
      } catch (e) {
        if (e instanceof Stale) {
          g.__restockaVersion = null;
          continue;
        }
        throw e;
      }
    }
    throw new Error("The database is busy. Please try again.");
  });
}

async function readPath<R>(fn: () => R): Promise<R> {
  const db = sql();
  const [meta] = await db`select version from restocka_meta where id = 1`;
  if (!meta) return writePath(fn); // first run: seed under the lock
  if (Number(meta.version) !== g.__restockaVersion || !g.__restocka) {
    const loaded = await db.begin("isolation level repeatable read", (tx) => load(tx));
    if (!loaded) throw new Stale();
    g.__restocka = loaded.state;
    g.__restockaVersion = loaded.version;
  }
  const before = fingerprint(g.__restocka!);
  let out: R;
  try {
    out = fn();
  } catch (e) {
    if (!keepsChanges(e)) g.__restockaVersion = null;
    else if (changed(before, g.__restocka!)) await persistIfCurrent(before);
    throw e;
  }
  if (changed(before, g.__restocka!)) await persistIfCurrent(before);
  return out;
}

/** Save changes made during a read, unless another server wrote first (then reload and redo). */
async function persistIfCurrent(before: Fingerprint) {
  const expected = g.__restockaVersion;
  await sql().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${LOCK_KEY})`;
    const [meta] = await tx`select version from restocka_meta where id = 1`;
    if (Number(meta.version) !== expected) throw new Stale();
    await save(tx, before, g.__restocka!);
  });
  g.__restockaVersion = (expected ?? 0) + 1;
}

async function writePath<R>(fn: () => R): Promise<R> {
  let out!: R;
  let failure: unknown = null;
  let newVersion = 0;
  try {
    await sql().begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(${LOCK_KEY})`;
      const [meta] = await tx`select version from restocka_meta where id = 1`;
      if (!meta) {
        const seeded = await seed(tx);
        g.__restocka = seeded.state;
        g.__restockaVersion = seeded.version;
      } else if (Number(meta.version) !== g.__restockaVersion || !g.__restocka) {
        const loaded = await load(tx);
        g.__restocka = loaded!.state;
        g.__restockaVersion = loaded!.version;
      }
      const before = fingerprint(g.__restocka!);
      try {
        out = fn();
      } catch (e) {
        if (!keepsChanges(e)) throw e; // roll back
        failure = e;
      }
      if (changed(before, g.__restocka!)) {
        await save(tx, before, g.__restocka!);
        newVersion = g.__restockaVersion! + 1;
      } else newVersion = g.__restockaVersion!;
    });
    g.__restockaVersion = newVersion;
  } catch (e) {
    g.__restockaVersion = null; // our copy may be half-changed; reload next time
    throw e;
  }
  if (failure) throw failure;
  return out;
}

/** For scripts: apply the schema file. */
export async function migrate(schemaSql: string) {
  await sql().unsafe(schemaSql);
}

export async function closeDb() {
  await g.__restockaSql?.end({ timeout: 5 });
  g.__restockaSql = undefined;
}
