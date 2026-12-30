// Daily Groq budget: shared Postgres counter when a database is configured,
// in-memory fallback otherwise (and on any DB error - fail open to the
// per-instance memory cap, never crash the LLM path).
// Per-IP / per-minute counters (count/minute) stay in-memory by design.
const mem = new Map();
let injectedQuery = null;
let poolPromise = null;
let schemaReadyFor = null;

export function reset() { mem.clear(); schemaReadyFor = null; }
export function setBudgetQuery(queryFn) {
  injectedQuery = typeof queryFn === "function" ? queryFn : null;
  schemaReadyFor = null;
}
export function count(bucket, key, win) {
  if (mem.size > 50000) mem.clear();
  const k = `${bucket}\0${key}\0${win}`;
  const n = (mem.get(k) || 0) + 1;
  mem.set(k, n);
  return n;
}
export function minute() { return Math.floor(Date.now() / 60000); }
export function day(now = Date.now()) { return Math.floor(now / 86400000); }
function intEnv(name, fallback) {
  const v = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(v) ? v : fallback;
}
export function groqDailyCap() { return intEnv("GROQ_DAILY_CAP", 1500); }
export function ipDailyCap() { return intEnv("LLM_IP_DAILY", 300); }
export function budgetDatabaseUrl() {
  return String(process.env.DATABASE_URL || process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL || process.env.NEON_DATABASE_URL || "").trim();
}
async function realQuery(sql, params) {
  if (!poolPromise) {
    poolPromise = (async () => {
      const { default: pg } = await import("pg");
      const connectionString = budgetDatabaseUrl();
      let isLocal = false, disableSsl = false;
      try {
        const u = new URL(connectionString);
        isLocal = u.hostname === "localhost" || u.hostname === "127.0.0.1";
        disableSsl = u.searchParams.get("sslmode") === "disable";
      } catch { /* hosted string: keep SSL on */ }
      return new pg.Pool({
        connectionString,
        ssl: isLocal || disableSsl ? false : { rejectUnauthorized: false },
        max: process.env.VERCEL ? 5 : 10,
        idleTimeoutMillis: 20000, connectionTimeoutMillis: 8000,
      });
    })();
  }
  const pool = await poolPromise;
  return pool.query(sql, params);
}
const CREATE_SQL =
  "CREATE TABLE IF NOT EXISTS budget_counters (" +
  "bucket TEXT NOT NULL, key TEXT NOT NULL, window_day BIGINT NOT NULL, " +
  "count BIGINT NOT NULL DEFAULT 0, PRIMARY KEY (bucket, key, window_day))";
const INCREMENT_SQL =
  "INSERT INTO budget_counters (bucket, key, window_day, count) VALUES ($1, $2, $3, 1) " +
  "ON CONFLICT (bucket, key, window_day) DO UPDATE SET count = budget_counters.count + 1 " +
  "RETURNING count";
export async function incrementShared(query, bucket, key, win) {
  if (schemaReadyFor !== query) { await query(CREATE_SQL, []); schemaReadyFor = query; }
  const res = await query(INCREMENT_SQL, [bucket, key, win]);
  const n = Number(res?.rows?.[0]?.count);
  if (!Number.isFinite(n)) throw new Error("budget counter returned no count");
  return n;
}
// True while today's Groq calls are within the hard daily cap (shared across
// instances via Postgres when DATABASE_URL is set; memory cap otherwise).
export async function allowGroqCall({ query, now = Date.now(), cap = groqDailyCap() } = {}) {
  if (cap <= 0) return false;
  const win = day(now);
  const q = query || injectedQuery || (budgetDatabaseUrl() ? realQuery : null);
  if (q) {
    try { return (await incrementShared(q, "groq_day", "all", win)) <= cap; }
    catch { schemaReadyFor = null; }
  }
  return count("groq_day", "all", win) <= cap;
}
