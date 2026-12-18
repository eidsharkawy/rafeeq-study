/**
 * Offline study rules — the pure, testable source of truth for public/sw.js.
 *
 * A service worker cannot import TypeScript, so sw.js mirrors these lists and
 * limits by hand. src/lib/__tests__/offline-sync.test.ts reads sw.js and fails
 * if the mirror drifts (pattern text or VERSION), so edit both together and
 * bump the SW VERSION whenever sw.js behaviour changes.
 */

/** Bump together with VERSION in public/sw.js. */
export const OFFLINE_SW_VERSION = "v8";

/** GET endpoints whose last successful response may be served offline (per-user cache). */
export const CACHEABLE_API_PATTERNS: readonly RegExp[] = [
  /^\/api\/auth\/parent$/,
  /^\/api\/children$/,
  /^\/api\/practice$/,
  /^\/api\/folders$/,
  /^\/api\/folders\/[^/]+$/,
  /^\/api\/folders\/[^/]+\/summary$/,
  /^\/api\/words$/,
  /^\/api\/cards$/,
  /^\/api\/review$/,
  /^\/api\/plan\/today$/,
  /^\/api\/learn\/daily$/,
  /^\/api\/learn\/mistakes$/,
  /^\/api\/learn\/focus-review$/,
  /^\/api\/learn\/words-of-the-day$/,
  /^\/api\/times-tables$/,
  /^\/api\/quizzes\/mine$/,
  /^\/api\/finals-revision$/,
  /^\/api\/gamification$/,
  /^\/api\/settings$/,
  /^\/api\/kg$/,
  /^\/api\/kg\/[^/]+$/,
];

/**
 * POST endpoints queued in IndexedDB while offline and replayed for the same
 * signed-in user when the network returns. Only small, progress-shaped writes:
 * no AI, no uploads. Exam submits and review finishes joined the queue in v7
 * (B6): they are idempotent on the server via submission_key (the exam id is
 * the natural fallback key), so a replayed request returns the first result
 * instead of double-awarding stars/XP.
 */
export const QUEUEABLE_POST_PATTERNS: readonly RegExp[] = [
  /^\/api\/words\/[^/]+\/progress$/,
  /^\/api\/cards\/[^/]+\/progress$/,
  /^\/api\/learn\/answer$/,
  /^\/api\/learn\/daily$/,
  /^\/api\/learn\/daily\/finish$/,
  /^\/api\/learn\/focus-review$/,
  /^\/api\/learn\/exam\/[^/]+$/,
  /^\/api\/practice$/,
  /^\/api\/times-tables$/,
  /^\/api\/kg\/[^/]+\/progress$/,
];

/** Pages whose HTML may be cached (only while a user is signed in) for offline opening. */
export const OFFLINE_PAGE_PATTERNS: readonly RegExp[] = [
  /^\/$/,
  /^\/review$/,
  /^\/daily-review$/,
  /^\/weak-words$/,
  /^\/mistakes$/,
  /^\/focus-review$/,
  /^\/finals-revision$/,
  /^\/levels$/,
  /^\/times-tables$/,
  /^\/times-tables\/[^/]+$/,
  /^\/folder\/[^/]+$/,
  /^\/play\/[^/]+\/[^/]+$/,
  /^\/kg(\/[^/]+)?$/,
];

/** Never intercepted: streaming media, auth handshakes, backups, AI, pronunciation. */
export const NEVER_PATTERNS: readonly RegExp[] = [
  /^\/api\/media/,
  /^\/api\/auth\/google/,
  /^\/api\/backup/,
  /^\/api\/ai\//,
  /^\/api\/pronunciation/,
  /^\/api\/books\//,
  /^\/api\/parent\//,
  /^\/api\/admin\//,
];

export const OUTBOX_MAX_ITEMS = 500;
export const OUTBOX_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
/** Exact-duplicate queued writes inside this window collapse into one (double-taps). */
export const OUTBOX_DEDUPE_WINDOW_MS = 10_000;
export const API_CACHE_MAX = 200;
export const PAGES_CACHE_MAX = 60;

/** Per-endpoint queued-body cap in bytes (times-tables sends up to 200 answers; exam submits carry the full answer map). */
export function maxQueuedBodyBytes(pathname: string): number {
  if (pathname === "/api/times-tables" || /^\/api\/learn\/exam\/[^/]+$/.test(pathname)) return 64_000;
  if (pathname === "/api/learn/daily/finish" || pathname === "/api/learn/focus-review") return 16_000;
  return 4_000;
}

export function isCacheableApi(pathname: string): boolean {
  return !NEVER_PATTERNS.some((re) => re.test(pathname)) && CACHEABLE_API_PATTERNS.some((re) => re.test(pathname));
}

export function isQueueablePost(pathname: string): boolean {
  return !NEVER_PATTERNS.some((re) => re.test(pathname)) && QUEUEABLE_POST_PATTERNS.some((re) => re.test(pathname));
}

export function isOfflinePage(pathname: string): boolean {
  return OFFLINE_PAGE_PATTERNS.some((re) => re.test(pathname));
}

export interface OutboxItem {
  id?: number;
  user: string;
  url: string;
  body: string;
  at: number;
  attempts?: number;
}

export type EnqueueDecision = "queue" | "duplicate" | "full" | "too-large" | "not-queueable" | "no-user";

/** Decide whether an offline POST may enter the outbox. Pure; sw.js mirrors it. */
export function decideEnqueue(
  existing: readonly OutboxItem[],
  candidate: OutboxItem,
  now: number = Date.now()
): EnqueueDecision {
  if (!candidate.user) return "no-user";
  if (!isQueueablePost(candidate.url)) return "not-queueable";
  if (candidate.body.length > maxQueuedBodyBytes(candidate.url)) return "too-large";
  const mine = existing.filter((it) => it.user === candidate.user);
  if (mine.length >= OUTBOX_MAX_ITEMS) return "full";
  const duplicate = mine.some(
    (it) => it.url === candidate.url && it.body === candidate.body && now - it.at <= OUTBOX_DEDUPE_WINDOW_MS
  );
  return duplicate ? "duplicate" : "queue";
}

export type FlushAction = "done" | "drop" | "keep-stop";

/**
 * What to do with a queued item after a replay attempt.
 * - 2xx: done. Other 4xx (gone/invalid): drop, it will never succeed.
 * - 401/403 (session expired — keep until the same user signs in again),
 *   429 (rate limited) and 5xx: keep this and everything after it, stop flushing.
 */
export function flushActionForStatus(status: number): FlushAction {
  if (status >= 200 && status < 300) return "done";
  if (status === 401 || status === 403 || status === 429 || status >= 500) return "keep-stop";
  return "drop";
}

export function isOutboxItemExpired(item: OutboxItem, now: number = Date.now()): boolean {
  return now - item.at > OUTBOX_MAX_AGE_MS;
}

/** Items belonging to `user` that are still worth replaying, oldest first. */
export function replayableItems(items: readonly OutboxItem[], user: string, now: number = Date.now()): OutboxItem[] {
  return items
    .filter((it) => it.user === user && !isOutboxItemExpired(it, now))
    .sort((a, b) => a.at - b.at || (a.id ?? 0) - (b.id ?? 0));
}
