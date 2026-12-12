import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-auto-certificates-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import { ensureEightIdeasSchema } from "../eight-ideas";
import { isNewDiscovery } from "../auto-certificates-core";
import {
  canAccessAutoCertificate,
  ensureAutoCertificatesSchema,
  getAutoCertificate,
  getAutoCertificatesForChild,
  getAutoCertificatesForParent,
  markAutoCertificatesSeen,
  syncAutoCertificates,
} from "../auto-certificates";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

// Sat 2026-12-19 noon Riyadh; previous family week 12-12..17 is finished.
const MS = Date.parse("2026-12-19T12:00:00+03:00");
const PREV_DAYS = ["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"];

function seedUnit(childId: string, unitId: string, masteredAt: string) {
  const d = getDb();
  d.prepare(
    `INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at)
     VALUES (?, NULL, ?, 'وحدة الألوان', 'unit', 'english', ?)`
  ).run(unitId, childId, masteredAt);
  for (let i = 0; i < 5; i++) {
    d.prepare("INSERT INTO vocab_words (id, folder_id, word, meaning_ar, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(`${unitId}-w${i}`, unitId, `word${i}`, `معنى ${i}`, masteredAt);
    d.prepare(
      "INSERT INTO word_progress (child_id, word_id, mastery_level, correct_count, wrong_count, updated_at) VALUES (?, ?, 3, 3, 0, ?)"
    ).run(childId, `${unitId}-w${i}`, masteredAt);
  }
}

describe("new-discovery window", () => {
  it("recent earns celebrate, old history is baseline", () => {
    expect(isNewDiscovery("2026-12-18T09:00:00.000Z", MS)).toBe(true);
    expect(isNewDiscovery("2026-10-01T09:00:00.000Z", MS)).toBe(false);
    expect(isNewDiscovery("not-a-date", MS)).toBe(false);
  });
});

describe("automatic discovery + issuance (temp DB)", () => {
  it("unit + parent-reward + weekly-goal + family-week certs appear by themselves", () => {
    const db = getDb();
    ensureAutoCertificatesSchema();
    ensureEightIdeasSchema();
    const now = new Date(MS).toISOString();
    const kid = db.prepare(
      "INSERT INTO children (id, parent_id, name, grade_level, avatar, color, sort_order, created_at) VALUES (?, ?, ?, ?, '🦁', '#E05A2B', ?, ?)"
    );
    kid.run("ac-winner", "parent-ac", "حذيفة", "الصف الرابع الابتدائي", 1, now);
    kid.run("ac-sibling", "parent-ac", "حازم", "الصف الثاني الإعدادي", 2, now);
    kid.run("ac-old", "parent-ac-old", "قديم", "الصف الرابع الابتدائي", 1, now);

    // Unit completed 2026-12-17 (recent) for winner; long ago for ac-old.
    seedUnit("ac-winner", "ac-unit", "2026-12-17T09:00:00.000Z");
    seedUnit("ac-old", "ac-unit-old", "2026-10-01T09:00:00.000Z");

    // Parent reward reached 2026-12-18.
    db.prepare(
      `INSERT INTO parent_rewards (id, parent_id, child_id, title, kind, target, baseline, status, created_at, achieved_at)
       VALUES ('ac-reward', 'parent-ac', 'ac-winner', 'لعبة جديدة', 'stars', 100, 0, 'achieved', ?, '2026-12-18T09:00:00.000Z')`
    ).run(now);

    // Daily goal on 5 study days of the 12-12 week.
    const goal = db.prepare(
      "INSERT INTO child_rewards (child_id, kind, code, day, earned_at) VALUES (?, 'goal', 'daily_goal', ?, ?)"
    );
    PREV_DAYS.slice(0, 5).forEach((day) => goal.run("ac-winner", day, `${day}T18:00:00.000Z`));

    // Family week: winner plays at target, sibling barely plays.
    const session = db.prepare(
      "INSERT INTO practice_sessions (id, folder_id, child_id, mode, score, total, stars_earned, duration_sec, created_at) VALUES (?, NULL, ?, 'quiz', ?, ?, 0, 60, ?)"
    );
    PREV_DAYS.forEach((day, i) => {
      const iso = new Date(`${day}T10:00:00+03:00`).toISOString();
      session.run(`ac-w-${i}`, "ac-winner", 23, 25, iso);
      session.run(`ac-s-${i}`, "ac-sibling", 5, 10, iso);
    });

    const first = getAutoCertificatesForChild("ac-winner", MS);
    expect(first.certificates.map((c) => c.key).sort()).toEqual([
      "family-week:2026-12-12",
      "parent-reward:ac-reward",
      "unit:ac-unit",
      "weekly-goal:2026-12-12",
    ]);
    // All four are recent -> all celebrate as new, named for the child.
    expect(first.newCertificates).toHaveLength(4);
    expect(first.certificates.every((c) => c.childName === "حذيفة")).toBe(true);
    // Unit cert prints via the existing page; goal certs via the new page.
    expect(first.certificates.find((c) => c.source === "unit")!.printUrl).toMatch(/^\/certificates\//);
    expect(first.certificates.find((c) => c.source === "parent_reward")!.printUrl).toMatch(/^\/auto-certificates\//);

    // Idempotent: same ids on re-sync, one row per achievement.
    const second = syncAutoCertificates("ac-winner", MS);
    expect(second.map((c) => c.id).sort()).toEqual(first.certificates.map((c) => c.id).sort());
    const rows = db.prepare("SELECT COUNT(*) AS n FROM auto_certificates WHERE child_id = ?").get("ac-winner") as { n: number };
    expect(Number(rows.n)).toBe(4);

    // Mark seen clears the celebration.
    expect(markAutoCertificatesSeen("ac-winner", MS)).toBe(4);
    expect(getAutoCertificatesForChild("ac-winner", MS).newCertificates).toEqual([]);

    // Old history is baseline-seen on first sync (no stale flood).
    const old = getAutoCertificatesForChild("ac-old", MS);
    expect(old.certificates).toHaveLength(1);
    expect(old.newCertificates).toEqual([]);

    // Sibling did not win -> no family-week certificate.
    const sibling = getAutoCertificatesForChild("ac-sibling", MS);
    expect(sibling.certificates.some((c) => c.source === "family_week")).toBe(false);

    // Parent sees only own children.
    const forParent = getAutoCertificatesForParent("parent-ac", MS);
    expect(forParent.children.map((c) => c.child.id)).toEqual(["ac-winner", "ac-sibling"]);

    // Ownership + fetch by id.
    const goalCert = first.certificates.find((c) => c.source === "parent_reward")!;
    expect(getAutoCertificate(goalCert.id, MS)?.id).toBe(goalCert.id);
    expect(canAccessAutoCertificate(goalCert, { parentId: "parent-ac" })).toBe(true);
    expect(canAccessAutoCertificate(goalCert, { parentId: "parent-ac-old" })).toBe(false);
    expect(canAccessAutoCertificate(goalCert, { studentChildId: "ac-winner" })).toBe(true);
    expect(canAccessAutoCertificate(goalCert, { studentChildId: "ac-sibling" })).toBe(false);
    expect(getAutoCertificate("00000000-0000-0000-0000-000000000000", MS)).toBeNull();

    // Revoked goal (reward cancelled) stops listing and fetching.
    db.prepare("UPDATE parent_rewards SET status = 'cancelled' WHERE id = 'ac-reward'").run();
    expect(syncAutoCertificates("ac-winner", MS).some((c) => c.key === "parent-reward:ac-reward")).toBe(false);
    expect(getAutoCertificate(goalCert.id, MS)).toBeNull();
  });
});
