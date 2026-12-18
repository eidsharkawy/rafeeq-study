import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CACHEABLE_API_PATTERNS,
  NEVER_PATTERNS,
  OFFLINE_PAGE_PATTERNS,
  OFFLINE_SW_VERSION,
  OUTBOX_MAX_ITEMS,
  QUEUEABLE_POST_PATTERNS,
  decideEnqueue,
  flushActionForStatus,
  isCacheableApi,
  isOfflinePage,
  isQueueablePost,
  maxQueuedBodyBytes,
  replayableItems,
  type OutboxItem,
} from "../offline-sync-core";

const item = (over: Partial<OutboxItem> = {}): OutboxItem => ({
  user: "u1",
  url: "/api/cards/abc/progress",
  body: JSON.stringify({ known: true }),
  at: 1_000_000,
  ...over,
});

describe("offline cacheable/queueable rules", () => {
  it("caches lessons, cards and study data opened before", () => {
    for (const p of ["/api/folders", "/api/folders/f1", "/api/folders/f1/summary", "/api/cards", "/api/words", "/api/learn/daily", "/api/plan/today", "/api/times-tables", "/api/review"]) {
      expect(isCacheableApi(p), p).toBe(true);
    }
  });

  it("never caches media, books, parent/admin or AI endpoints", () => {
    for (const p of ["/api/media/m1", "/api/books/b1/file", "/api/parent/insights", "/api/admin/parents", "/api/ai/extract", "/api/backup", "/api/auth/google/start"]) {
      expect(isCacheableApi(p), p).toBe(false);
      expect(isQueueablePost(p), p).toBe(false);
    }
  });

  it("queues progress answers and (since B6) idempotent star/XP submissions", () => {
    for (const p of ["/api/words/w1/progress", "/api/cards/c1/progress", "/api/learn/answer", "/api/learn/daily", "/api/practice", "/api/times-tables", "/api/kg/u1/progress"]) {
      expect(isQueueablePost(p), p).toBe(true);
    }
    // B6: exam submits and review finishes are idempotent on the server via
    // submission_key, so replaying them from the outbox is safe now.
    expect(isQueueablePost("/api/learn/daily/finish")).toBe(true);
    expect(isQueueablePost("/api/learn/focus-review")).toBe(true);
    expect(isQueueablePost("/api/learn/exam/e1")).toBe(true);
    // The exam collection endpoint itself (creating an exam) stays online-only.
    expect(isQueueablePost("/api/learn/exam")).toBe(false);
    expect(isQueueablePost("/api/cards")).toBe(false);
  });

  it("opens previously visited study pages offline, not parent/login", () => {
    for (const p of ["/", "/daily-review", "/times-tables", "/times-tables/speed", "/folder/f1", "/play/f1/quiz", "/weak-words", "/mistakes"]) {
      expect(isOfflinePage(p), p).toBe(true);
    }
    for (const p of ["/parent", "/login", "/lectures/l1", "/exam/e1"]) {
      expect(isOfflinePage(p), p).toBe(false);
    }
  });
});

describe("outbox enqueue decisions", () => {
  it("queues a normal offline answer", () => {
    expect(decideEnqueue([], item(), 1_000_000)).toBe("queue");
  });

  it("collapses an exact duplicate inside the dedupe window only", () => {
    const existing = [item()];
    expect(decideEnqueue(existing, item({ at: 1_005_000 }), 1_005_000)).toBe("duplicate");
    expect(decideEnqueue(existing, item({ at: 1_060_000 }), 1_060_000)).toBe("queue");
    // Same endpoint, different answer: not a duplicate.
    expect(decideEnqueue(existing, item({ body: JSON.stringify({ known: false }) }), 1_001_000)).toBe("queue");
    // Another user's identical answer: not a duplicate.
    expect(decideEnqueue(existing, item({ user: "u2" }), 1_001_000)).toBe("queue");
  });

  it("rejects no-user, non-queueable and oversized bodies", () => {
    expect(decideEnqueue([], item({ user: "" }))).toBe("no-user");
    expect(decideEnqueue([], item({ url: "/api/learn/exam" }))).toBe("not-queueable");
    expect(decideEnqueue([], item({ body: "x".repeat(4001) }))).toBe("too-large");
    // Times-tables legitimately sends bigger answer batches.
    expect(maxQueuedBodyBytes("/api/times-tables")).toBeGreaterThan(maxQueuedBodyBytes("/api/practice"));
    expect(decideEnqueue([], item({ url: "/api/times-tables", body: "x".repeat(20_000) }))).toBe("queue");
  });

  it("caps the queue per user", () => {
    const full = Array.from({ length: OUTBOX_MAX_ITEMS }, (_, i) => item({ body: `b${i}`, at: i }));
    expect(decideEnqueue(full, item({ body: "new" }), 2_000_000)).toBe("full");
    expect(decideEnqueue(full, item({ user: "u2", body: "new" }), 2_000_000)).toBe("queue");
  });
});

describe("outbox flush decisions", () => {
  it("done on 2xx, drop on permanent 4xx, keep+stop on auth/rate/server trouble", () => {
    expect(flushActionForStatus(200)).toBe("done");
    expect(flushActionForStatus(202)).toBe("done");
    expect(flushActionForStatus(400)).toBe("drop");
    expect(flushActionForStatus(404)).toBe("drop");
    expect(flushActionForStatus(401)).toBe("keep-stop");
    expect(flushActionForStatus(403)).toBe("keep-stop");
    expect(flushActionForStatus(429)).toBe("keep-stop");
    expect(flushActionForStatus(500)).toBe("keep-stop");
    expect(flushActionForStatus(503)).toBe("keep-stop");
  });

  it("replays only the same user's unexpired items, oldest first", () => {
    const now = 10 * 24 * 3600 * 1000;
    const items = [
      item({ id: 3, at: now - 1000 }),
      item({ id: 1, at: now - 5000 }),
      item({ id: 2, user: "u2", at: now - 9000 }),
      item({ id: 4, at: now - 8 * 24 * 3600 * 1000 }), // expired (>7 days)
    ];
    expect(replayableItems(items, "u1", now).map((i) => i.id)).toEqual([1, 3]);
  });
});

describe("public/sw.js mirror drift check", () => {
  const sw = fs.readFileSync(path.join(process.cwd(), "public", "sw.js"), "utf8");

  it("uses the same VERSION (bump both together)", () => {
    expect(sw).toContain(`const VERSION = "${OFFLINE_SW_VERSION}"`);
    // Old shells are dropped on activate; skipWaiting keeps updates prompt.
    expect(sw).toContain("skipWaiting");
    expect(sw).toContain('k.startsWith("rafeeq-shell-")');
  });

  it("mirrors every pattern from offline-sync-core", () => {
    for (const re of [...CACHEABLE_API_PATTERNS, ...QUEUEABLE_POST_PATTERNS, ...OFFLINE_PAGE_PATTERNS, ...NEVER_PATTERNS]) {
      expect(sw, re.source).toContain(`/${re.source}/`);
    }
  });

  it("keeps the outbox safeguards", () => {
    expect(sw).toContain("rafeeq-outbox"); // IndexedDB + Background Sync tag
    expect(sw).toContain('addEventListener("sync"');
    expect(sw).toContain("OUTBOX_MAX_ITEMS = 500");
    expect(sw).toContain("OUTBOX_MAX_AGE_MS = 7 * 24 * 3600 * 1000");
    expect(sw).toContain("outbox-status");
  });
});
