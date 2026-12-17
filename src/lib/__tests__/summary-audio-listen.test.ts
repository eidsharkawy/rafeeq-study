import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-listen-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import {
  creditableListenInterval,
  listenCoveredSec,
  listenEntitledXp,
  listenFullXp,
  listeningCompetitionBonus,
  mergeListenIntervals,
} from "../summary-audio-listen-core";
import { heartbeatListenSession, startListenSession } from "../summary-audio-listen";
import { scoreDay } from "../sibling-competition-core";
import { competitionActivityFor } from "../competition-activity";
import { dayKey } from "../dates";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
});

describe("listening XP core", () => {
  it("full XP is proportional to duration, clamped 5..20", () => {
    expect(listenFullXp(60)).toBe(5);
    expect(listenFullXp(150)).toBe(5);
    expect(listenFullXp(300)).toBe(10);
    expect(listenFullXp(600)).toBe(20);
    expect(listenFullXp(3600)).toBe(20);
    expect(listenFullXp(0)).toBe(0);
  });

  it("entitled XP is proportional, full at 85% coverage, half cap on review days", () => {
    // 300s lesson, cap 10 first day.
    expect(listenEntitledXp({ durationSec: 300, coveredSec: 5, heardBeforeToday: false })).toBe(0);
    expect(listenEntitledXp({ durationSec: 300, coveredSec: 127.5, heardBeforeToday: false })).toBe(5);
    expect(listenEntitledXp({ durationSec: 300, coveredSec: 255, heardBeforeToday: false })).toBe(10);
    expect(listenEntitledXp({ durationSec: 300, coveredSec: 300, heardBeforeToday: false })).toBe(10);
    // Review day: half cap.
    expect(listenEntitledXp({ durationSec: 300, coveredSec: 300, heardBeforeToday: true })).toBe(5);
  });

  it("seeking to the end, muted playback and forged jumps earn nothing", () => {
    const base = { wallSec: 8, rate: 1, muted: false, volume: 1, durationSec: 300 };
    expect(creditableListenInterval({ ...base, prevPosSec: 0, posSec: 8 })).toEqual([0, 8]);
    expect(creditableListenInterval({ ...base, prevPosSec: 0, posSec: 295 })).toBeNull(); // seek
    expect(creditableListenInterval({ ...base, prevPosSec: 0, posSec: 8, muted: true })).toBeNull();
    expect(creditableListenInterval({ ...base, prevPosSec: 0, posSec: 8, volume: 0 })).toBeNull();
    expect(creditableListenInterval({ ...base, prevPosSec: 50, posSec: 40 })).toBeNull(); // rewind
    // 1.25x speed is legitimate.
    expect(creditableListenInterval({ ...base, rate: 1.25, prevPosSec: 0, posSec: 10 })).toEqual([0, 10]);
  });

  it("re-listening a covered span adds no coverage (interval union)", () => {
    const merged = mergeListenIntervals([[0, 100], [50, 120], [200, 240]]);
    expect(listenCoveredSec(merged)).toBe(160);
  });

  it("competition bonus is separate, capped at 10, listening alone cannot beat solving", () => {
    expect(listeningCompetitionBonus(0)).toBe(0);
    expect(listeningCompetitionBonus(10)).toBe(5);
    expect(listeningCompetitionBonus(30)).toBe(10);
    const listenOnly = scoreDay({ day: "2026-12-16", answered: 0, correct: 0, sets: 0, listeningXp: 30 }, 20);
    expect(listenOnly.points).toBe(10);
    expect(listenOnly.accuracy).toBe(0);
    const solver = scoreDay({ day: "2026-12-16", answered: 20, correct: 16, sets: 1, listeningXp: 0 }, 20);
    expect(solver.points).toBe(80);
    expect(solver.points).toBeGreaterThan(listenOnly.points);
    // Accuracy untouched by listening; total capped at 100.
    const both = scoreDay({ day: "2026-12-16", answered: 20, correct: 20, sets: 1, listeningXp: 30 }, 20);
    expect(both.accuracy).toBe(1);
    expect(both.points).toBe(100);
    const half = scoreDay({ day: "2026-12-16", answered: 10, correct: 5, sets: 1, listeningXp: 10 }, 20);
    expect(half.accuracy).toBe(0.5);
    expect(half.listeningBonus).toBe(5);
    expect(half.points).toBe(30); // 100 × 0.5 effort × 0.5 accuracy + 5
  });
});

describe("listening XP server tracking", () => {
  function seedChild(id: string) {
    getDb()
      .prepare(
        "INSERT OR IGNORE INTO children (id, parent_id, name, grade_level, avatar, color, sort_order, created_at) VALUES (?, 'parent-owner', 'مستمع', 'الصف الثاني الإعدادي', '🦁', '#000', 9, ?)"
      )
      .run(id, new Date().toISOString());
  }

  /** Simulate honest listening in 10s heartbeat steps. */
  function listen(child: string, folder: string, duration: number, seconds: number, startMs: number) {
    const s = startListenSession(child, folder, { positionSec: 0, durationSec: duration }, startMs);
    expect(s).not.toBeNull();
    let last = s!;
    for (let t = 10; t <= seconds; t += 10) {
      last = heartbeatListenSession(
        child,
        folder,
        { sessionId: s!.sessionId, positionSec: t, rate: 1, muted: false, volume: 1 },
        startMs + t * 1000
      )!;
    }
    return last;
  }

  it("grants proportional XP for real coverage, once per lesson per day", () => {
    seedChild("kid-listen");
    const base = Date.now();
    // Half of a 300s lesson (cap 10): ~5 XP.
    const half = listen("kid-listen", "folder-a", 300, 130, base);
    expect(half.coveragePct).toBe(43);
    expect(half.xpTodayLesson).toBe(5);
    // Continue the same lesson to the end in a new session: tops up to 10, no double-pay.
    const s2 = startListenSession("kid-listen", "folder-a", { positionSec: 130, durationSec: 300 }, base + 200_000)!;
    let last = s2;
    for (let t = 140; t <= 300; t += 10) {
      last = heartbeatListenSession(
        "kid-listen",
        "folder-a",
        { sessionId: s2.sessionId, positionSec: t, rate: 1, muted: false, volume: 1 },
        base + 200_000 + (t - 130) * 1000
      )!;
    }
    expect(last.completed).toBe(true);
    expect(last.xpTodayLesson).toBe(10);
    // Replaying the whole lesson again today grants nothing more.
    const replay = listen("kid-listen", "folder-a", 300, 300, base + 600_000);
    expect(replay.xpTodayLesson).toBe(10);
    expect(replay.xpGranted).toBe(0);
    const xpRows = getDb()
      .prepare("SELECT COALESCE(SUM(xp),0) AS n FROM xp_events WHERE child_id='kid-listen' AND kind='summary-audio'")
      .get() as { n: number };
    expect(xpRows.n).toBe(10);
  });

  it("seek-to-end and instant replay grant nothing", () => {
    seedChild("kid-cheat");
    const base = Date.now();
    const s = startListenSession("kid-cheat", "folder-b", { positionSec: 0, durationSec: 300 }, base)!;
    const jumped = heartbeatListenSession(
      "kid-cheat",
      "folder-b",
      { sessionId: s.sessionId, positionSec: 298, rate: 1, muted: false, volume: 1 },
      base + 8_000
    )!;
    expect(jumped.coveredSec).toBe(0);
    expect(jumped.xpGranted).toBe(0);
    // Muted honest-paced playback also earns nothing.
    const s2 = startListenSession("kid-cheat", "folder-b", { positionSec: 0, durationSec: 300 }, base + 20_000)!;
    let last = s2;
    for (let t = 10; t <= 100; t += 10) {
      last = heartbeatListenSession(
        "kid-cheat",
        "folder-b",
        { sessionId: s2.sessionId, positionSec: t, rate: 1, muted: true, volume: 1 },
        base + 20_000 + t * 1000
      )!;
    }
    expect(last.coveredSec).toBe(0);
    expect(last.xpTodayLesson).toBe(0);
  });

  it("daily cap is 30 listening XP across lessons", () => {
    seedChild("kid-cap");
    const base = Date.now();
    // Four 600s lessons (20 XP each uncapped) listened fully, spaced in time.
    let last = listen("kid-cap", "folder-c1", 600, 600, base);
    expect(last.xpTodayTotal).toBe(20);
    last = listen("kid-cap", "folder-c2", 600, 600, base + 700_000);
    expect(last.xpTodayTotal).toBe(30); // capped, not 40
    last = listen("kid-cap", "folder-c3", 600, 600, base + 1_400_000);
    expect(last.xpTodayTotal).toBe(30);
    expect(last.xpGranted).toBe(0);
  });

  it("competition activity carries listeningXp separately from answered/correct", () => {
    const today = dayKey();
    const buckets = competitionActivityFor("kid-listen", today, today);
    const bucket = buckets.find((b) => b.day === today);
    expect(bucket?.listeningXp).toBe(10);
    expect(bucket?.answered || 0).toBe(0);
  });
});
