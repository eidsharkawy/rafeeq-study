import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-certificates-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import {
  certificateLines,
  formatCertificateDate,
  isUnitEligible,
  UNIT_MASTERY_RATIO,
  UNIT_MIN_ITEMS,
} from "../certificates-core";
import {
  canAccessCertificate,
  eligibleAchievements,
  getCertificatesForParent,
  getIssuedCertificate,
  listCertificatesForChild,
} from "../certificates";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

const NOW = "2026-12-01T09:00:00.000Z";
let seq = 0;

function seedChild(parentId = "parent-owner", name = "حازم") {
  seq += 1;
  const id = `child-cert-${seq}`;
  getDb()
    .prepare(
      "INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, ?, ?, ?, ?)"
    )
    .run(id, parentId, name, "الصف الرابع الابتدائي", NOW);
  return id;
}

function seedUnit(
  childId: string,
  opts: { words: number; masteredWords: number; cards?: number; masteredCards?: number; name?: string }
) {
  seq += 1;
  const unitId = `unit-cert-${seq}`;
  const d = getDb();
  d.prepare(
    `INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at)
     VALUES (?, NULL, ?, ?, 'unit', 'english', ?)`
  ).run(unitId, childId, opts.name || "وحدة الألوان", NOW);
  for (let i = 0; i < opts.words; i++) {
    const wordId = `${unitId}-w${i}`;
    d.prepare(
      `INSERT INTO vocab_words (id, folder_id, word, meaning_ar, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(wordId, unitId, `word${i}`, `معنى ${i}`, NOW);
    if (i < opts.masteredWords) {
      d.prepare(
        `INSERT INTO word_progress (child_id, word_id, mastery_level, correct_count, wrong_count, updated_at)
         VALUES (?, ?, 3, 3, 0, ?)`
      ).run(childId, wordId, NOW);
    }
  }
  for (let i = 0; i < (opts.cards || 0); i++) {
    const cardId = `${unitId}-c${i}`;
    d.prepare(
      `INSERT INTO study_cards (id, folder_id, front, back, created_at) VALUES (?, ?, ?, ?, ?)`
    ).run(cardId, unitId, `سؤال ${i}`, `إجابة ${i}`, NOW);
    if (i < (opts.masteredCards || 0)) {
      d.prepare(
        `INSERT INTO card_progress (child_id, card_id, mastery_level, updated_at)
         VALUES (?, ?, 4, ?)`
      ).run(childId, cardId, NOW);
    }
  }
  return unitId;
}

function seedTable(childId: string, n: number, mastered: boolean, at = NOW) {
  // Touch the times schema via eligibility first.
  eligibleAchievements(childId);
  getDb()
    .prepare(
      `INSERT OR REPLACE INTO tt_progress
         (child_id, table_n, steps_done, mastered, best_accuracy, best_avg_ms, mastered_at, updated_at)
       VALUES (?, ?, 4, ?, 1, 2000, ?, ?)`
    )
    .run(childId, n, mastered ? 1 : 0, mastered ? at : "", at);
}

describe("unit eligibility core (80% mastered, at least 5 items, level >= 3)", () => {
  it("threshold boundaries", () => {
    expect(UNIT_MIN_ITEMS).toBe(5);
    expect(UNIT_MASTERY_RATIO).toBe(0.8);
    expect(isUnitEligible(5, 4)).toBe(true); // exactly 80%
    expect(isUnitEligible(5, 3)).toBe(false);
    expect(isUnitEligible(10, 8)).toBe(true);
    expect(isUnitEligible(10, 7)).toBe(false);
    expect(isUnitEligible(4, 4)).toBe(false); // too small to certify
    expect(isUnitEligible(0, 0)).toBe(false);
    expect(isUnitEligible(5, 6)).toBe(false); // impossible counts rejected
  });
});

describe("eligible achievements from real recorded progress", () => {
  it("completed unit earns a certificate; not-yet-earned unit is excluded", () => {
    const child = seedChild();
    seedUnit(child, { words: 10, masteredWords: 8, name: "وحدة الألوان" });
    seedUnit(child, { words: 10, masteredWords: 5, name: "وحدة الحيوانات" });
    seedUnit(child, { words: 3, masteredWords: 3, cards: 2, masteredCards: 2, name: "وحدة صغيرة" });

    const eligible = eligibleAchievements(child);
    const units = eligible.filter((a) => a.kind === "unit");
    expect(units.map((u) => u.title).sort()).toEqual([
      "إتمام وحدة «وحدة الألوان»",
      "إتمام وحدة «وحدة صغيرة»",
    ]);
    expect(units.find((u) => u.title.includes("الألوان"))?.detail).toContain("8 من 10");
    expect(eligible.some((a) => a.title.includes("الحيوانات"))).toBe(false);
  });

  it("mastered times table + final certificate + badge; unmastered table excluded", () => {
    const child = seedChild();
    seedTable(child, 2, true);
    seedTable(child, 3, false);
    const d = getDb();
    d.prepare("INSERT INTO tt_certificates (child_id, earned_at) VALUES (?, ?)").run(child, NOW);
    d.prepare(
      "INSERT INTO child_rewards (child_id, kind, code, day, earned_at) VALUES (?, 'badge', 'times_master', '', ?)"
    ).run(child, NOW);
    d.prepare(
      "INSERT INTO child_rewards (child_id, kind, code, day, earned_at) VALUES (?, 'badge', 'words_10', '', ?)"
    ).run(child, NOW);

    const eligible = eligibleAchievements(child);
    expect(eligible.map((a) => a.key).sort()).toEqual([
      "badge:words_10",
      "times-final",
      "times-table:2",
    ]);
    // times_master badge folded into the final certificate, not duplicated.
    expect(eligible.filter((a) => a.title === "حافظ جدول الضرب")).toHaveLength(1);
    expect(eligible.find((a) => a.key === "times-table:2")?.title).toBe("إتقان جدول ضرب 2");
  });

  it("a child with no progress earns nothing", () => {
    const child = seedChild();
    expect(eligibleAchievements(child)).toEqual([]);
    expect(listCertificatesForChild(child)).toEqual([]);
  });
});

describe("idempotent issuance and date stability", () => {
  it("re-listing returns the same id and earned date, one row only", () => {
    const child = seedChild();
    seedUnit(child, { words: 5, masteredWords: 5 });
    seedTable(child, 4, true);

    const first = listCertificatesForChild(child);
    const second = listCertificatesForChild(child);
    expect(first).toHaveLength(2);
    expect(second.map((c) => c.id).sort()).toEqual(first.map((c) => c.id).sort());
    expect(second.map((c) => c.earnedAt).sort()).toEqual(first.map((c) => c.earnedAt).sort());
    const rows = getDb()
      .prepare("SELECT COUNT(*) AS n FROM issued_certificates WHERE child_id = ?")
      .get(child) as { n: number };
    expect(Number(rows.n)).toBe(2);
    // Ids are unguessable UUIDs, not sequential or derived from the child.
    for (const c of first) {
      expect(c.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
      expect(c.id).not.toContain(child);
    }
  });

  it("revoked achievement stops listing; re-earning refreshes the date", () => {
    const child = seedChild();
    seedTable(child, 5, true, "2026-11-01T09:00:00.000Z");
    const [cert] = listCertificatesForChild(child);
    expect(cert.earnedAt).toBe("2026-11-01T09:00:00.000Z");

    // Parent reset: mastery gone -> certificate no longer listed or fetchable.
    seedTable(child, 5, false);
    expect(listCertificatesForChild(child)).toEqual([]);
    expect(getIssuedCertificate(cert.id)).toBeNull();

    // Re-earned later (after issuance): same certificate id, new earned date.
    const later = new Date(Date.now() + 60_000).toISOString();
    seedTable(child, 5, true, later);
    const [again] = listCertificatesForChild(child);
    expect(again.id).toBe(cert.id);
    expect(again.earnedAt).toBe(later);
  });
});

describe("ownership (parent own children, student own only)", () => {
  it("cross-family access is denied, own access allowed", () => {
    const mine = seedChild("parent-a", "حازم");
    const theirs = seedChild("parent-b", "طفل آخر");
    seedTable(mine, 6, true);
    seedTable(theirs, 6, true);
    const [myCert] = listCertificatesForChild(mine);
    const [theirCert] = listCertificatesForChild(theirs);

    expect(canAccessCertificate(myCert, { parentId: "parent-a" })).toBe(true);
    expect(canAccessCertificate(myCert, { parentId: "parent-b" })).toBe(false);
    expect(canAccessCertificate(theirCert, { parentId: "parent-a" })).toBe(false);
    expect(canAccessCertificate(myCert, { studentChildId: mine })).toBe(true);
    expect(canAccessCertificate(myCert, { studentChildId: theirs })).toBe(false);
    expect(canAccessCertificate(myCert, {})).toBe(false);

    const forParent = getCertificatesForParent("parent-a");
    expect(forParent.children.map((c) => c.child.id)).toEqual([mine]);
    expect(forParent.children[0].certificates.map((c) => c.id)).toEqual([myCert.id]);
  });

  it("unknown certificate id returns null", () => {
    expect(getIssuedCertificate("00000000-0000-0000-0000-000000000000")).toBeNull();
    expect(getIssuedCertificate("")).toBeNull();
  });
});

describe("certificate content model (Arabic)", () => {
  it("lines carry child name, achievement, grade and Arabic date", () => {
    const child = seedChild("parent-owner", "حذيفة");
    seedUnit(child, { words: 5, masteredWords: 4, name: "وحدة الألوان" });
    const [cert] = listCertificatesForChild(child);
    const lines = certificateLines(cert);
    expect(lines.brand).toBe("رفيق المذاكرة");
    expect(lines.heading).toBe("شهادة تقدير");
    expect(lines.childName).toBe("حذيفة");
    expect(lines.gradeLevel).toBe("الصف الرابع الابتدائي");
    expect(lines.title).toContain("وحدة الألوان");
    expect(lines.detail).toContain("4 من 5");
    expect(lines.signatureLabel).toBe("توقيع ولي الأمر");
    // 2026-12-01 in Riyadh, Arabic-Indic digits.
    expect(lines.dateLabel).toContain("٢٠٢٦");
    expect(formatCertificateDate("not-a-date")).toBe("");
  });
});
