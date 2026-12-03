/**
 * In-memory login throttling and request rate limiting (single pm2 process).
 * Counters reset on restart; that is acceptable for brute-force protection.
 */

interface FailureEntry {
  count: number;
  firstAt: number;
  lockedUntil: number;
}

interface WindowEntry {
  count: number;
  resetAt: number;
}

declare global {
  var __rafeeqLoginFailures: Map<string, FailureEntry> | undefined;
  var __rafeeqRateWindows: Map<string, WindowEntry> | undefined;
}

const ACCOUNT_MAX_FAILURES = 5;
const IP_MAX_FAILURES = 20;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;

function failures(): Map<string, FailureEntry> {
  if (!globalThis.__rafeeqLoginFailures) globalThis.__rafeeqLoginFailures = new Map();
  return globalThis.__rafeeqLoginFailures;
}

function windows(): Map<string, WindowEntry> {
  if (!globalThis.__rafeeqRateWindows) globalThis.__rafeeqRateWindows = new Map();
  return globalThis.__rafeeqRateWindows;
}

function prune(now: number) {
  const f = failures();
  if (f.size > 5000) {
    for (const [k, v] of f) {
      if (v.lockedUntil < now && now - v.firstAt > FAILURE_WINDOW_MS) f.delete(k);
    }
  }
  const w = windows();
  if (w.size > 5000) {
    for (const [k, v] of w) if (v.resetAt < now) w.delete(k);
  }
}

export function getClientIp(request: Request): string {
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const fwd = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || "local";
}

/** Returns remaining lock time in ms (0 when not locked). */
export function getLoginLockMs(scope: string, account: string, ip: string): number {
  const now = Date.now();
  const f = failures();
  let max = 0;
  for (const key of [`${scope}:acct:${account}`, `${scope}:ip:${ip}`]) {
    const e = f.get(key);
    if (e && e.lockedUntil > now) max = Math.max(max, e.lockedUntil - now);
  }
  return max;
}

export function recordLoginFailure(scope: string, account: string, ip: string) {
  const now = Date.now();
  prune(now);
  const f = failures();
  const entries: Array<[string, number]> = [
    [`${scope}:acct:${account}`, ACCOUNT_MAX_FAILURES],
    [`${scope}:ip:${ip}`, IP_MAX_FAILURES],
  ];
  for (const [key, max] of entries) {
    let e = f.get(key);
    if (!e || now - e.firstAt > FAILURE_WINDOW_MS) {
      e = { count: 0, firstAt: now, lockedUntil: 0 };
    }
    e.count += 1;
    if (e.count >= max) {
      e.lockedUntil = now + LOCK_MS;
      e.count = 0;
      e.firstAt = now;
    }
    f.set(key, e);
  }
}

export function clearLoginFailures(scope: string, account: string) {
  failures().delete(`${scope}:acct:${account}`);
}

export function lockedMessage(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60000));
  return `محاولات كثيرة غير صحيحة. تم إيقاف الدخول مؤقتاً، حاول مرة أخرى بعد ${minutes} دقيقة.`;
}

/** Fixed-window rate limiter. Returns true when the request is allowed. */
export function allowRequest(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  prune(now);
  const w = windows();
  const e = w.get(key);
  if (!e || e.resetAt <= now) {
    w.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (e.count >= limit) return false;
  e.count += 1;
  return true;
}
