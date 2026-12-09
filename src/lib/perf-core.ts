/**
 * Pure core for performance work: a tiny in-memory TTL cache with explicit
 * invalidation, and the slow/error summary maths shown to the parent.
 * No DB or framework imports, so it is trivially testable.
 */

export interface TtlCache<T> {
  get(key: string): T | undefined;
  set(key: string, value: T): void;
  /** Drop one key, or everything when no key is given. */
  invalidate(key?: string): void;
  size(): number;
}

/**
 * Short-lived cache for data that is read on almost every page (folder tree,
 * foundation structure) but changes rarely. Correctness rule: every write
 * path that can change the cached data must call invalidate() — the TTL is
 * only a safety net, never the invalidation strategy.
 */
export function createTtlCache<T>(ttlMs: number, now: () => number = Date.now): TtlCache<T> {
  const store = new Map<string, { value: T; expiresAt: number }>();
  return {
    get(key) {
      const hit = store.get(key);
      if (!hit) return undefined;
      if (hit.expiresAt <= now()) {
        store.delete(key);
        return undefined;
      }
      return hit.value;
    },
    set(key, value) {
      store.set(key, { value, expiresAt: now() + ttlMs });
    },
    invalidate(key) {
      if (key === undefined) store.clear();
      else store.delete(key);
    },
    size() {
      return store.size;
    },
  };
}

/** A page/API slower than this (ms) is worth telling the parent about. */
export const SLOW_PAGE_MS = 2500;
/** Repeated client errors at/above this count in the window raise a banner. */
export const ERROR_ALERT_MIN = 3;

export interface PerfEventRow {
  kind: "slow" | "error";
  route: string;
  ms: number;
  message: string;
  created_at: string;
}

export interface PerfSummary {
  slowCount: number;
  errorCount: number;
  /** Slowest routes first: route, hits, average ms, worst ms. */
  slowestRoutes: Array<{ route: string; hits: number; avgMs: number; worstMs: number }>;
  /** Most repeated error messages first. */
  topErrors: Array<{ message: string; route: string; hits: number; lastAt: string }>;
  /** True when the parent should see a heads-up banner. */
  needsAttention: boolean;
  attentionReason: string;
}

export function summarizePerfEvents(events: PerfEventRow[]): PerfSummary {
  const slow = events.filter((e) => e.kind === "slow");
  const errors = events.filter((e) => e.kind === "error");

  const byRoute = new Map<string, { hits: number; total: number; worst: number }>();
  for (const e of slow) {
    const r = byRoute.get(e.route) || { hits: 0, total: 0, worst: 0 };
    r.hits += 1;
    r.total += e.ms;
    r.worst = Math.max(r.worst, e.ms);
    byRoute.set(e.route, r);
  }
  const slowestRoutes = [...byRoute.entries()]
    .map(([route, r]) => ({ route, hits: r.hits, avgMs: Math.round(r.total / r.hits), worstMs: r.worst }))
    .sort((a, b) => b.worstMs - a.worstMs)
    .slice(0, 5);

  const byError = new Map<string, { message: string; route: string; hits: number; lastAt: string }>();
  for (const e of errors) {
    const key = `${e.route}::${e.message}`;
    const r = byError.get(key) || { message: e.message, route: e.route, hits: 0, lastAt: e.created_at };
    r.hits += 1;
    if (e.created_at > r.lastAt) r.lastAt = e.created_at;
    byError.set(key, r);
  }
  const topErrors = [...byError.values()].sort((a, b) => b.hits - a.hits).slice(0, 5);

  const repeated = topErrors[0]?.hits ?? 0;
  const needsAttention = repeated >= ERROR_ALERT_MIN || slow.length >= 5;
  const attentionReason = !needsAttention
    ? ""
    : repeated >= ERROR_ALERT_MIN
      ? `في خطأ بيتكرر ${repeated} مرات في صفحة ${topErrors[0].route}`
      : `في ${slow.length} مرات صفحات فتحت ببطء الأسبوع ده`;

  return {
    slowCount: slow.length,
    errorCount: errors.length,
    slowestRoutes,
    topErrors,
    needsAttention,
    attentionReason,
  };
}

/** Keep only a safe, short route label (no query strings, no ids beyond segments). */
export function sanitizeRoute(raw: string): string {
  const path = String(raw || "/").split("?")[0].split("#")[0].slice(0, 120);
  return path.startsWith("/") ? path : `/${path}`;
}

export function sanitizePerfMessage(raw: string): string {
  return String(raw || "")
    .replace(/https?:\/\/\S+/g, "[link]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}
