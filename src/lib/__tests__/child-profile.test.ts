import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-child-profile-test-"));
const dbPath = path.join(tmpDir, "test.db");
process.env.DATABASE_PATH = dbPath;

// Pre-phase-1 database shape: children WITHOUT gender/birth_date/appearance,
// with an existing student who must survive the migration untouched (NULLs).
{
  const raw = new DatabaseSync(dbPath);
  raw.exec(`CREATE TABLE children (
    id TEXT PRIMARY KEY,
    parent_id TEXT NOT NULL DEFAULT 'parent-owner',
    name TEXT NOT NULL,
    grade_level TEXT NOT NULL DEFAULT '',
    avatar TEXT NOT NULL DEFAULT '🦁',
    color TEXT NOT NULL DEFAULT '#C44A20',
    sort_order INTEGER NOT NULL DEFAULT 0,
    username TEXT,
    password_salt TEXT,
    password_hash TEXT,
    created_at TEXT NOT NULL
  )`);
  raw
    .prepare(
      "INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES ('kid-legacy', 'parent-1', 'طالب قديم', 'الصف الرابع الابتدائي', ?)"
    )
    .run(new Date().toISOString());
  raw.close();
}

import { afterAll, describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChildProfileFields } from "../../components/ChildProfileFields";
import { closeDb, createChild, getChildById, getDb, updateChild } from "../db";
import { getDisplayPrefs, setDisplayPrefs } from "../eight-ideas";
import {
  ageLabelAr,
  ageYearsFromBirthDate,
  normalizeAppearance,
  normalizeBirthDate,
  suggestGenderFromName,
} from "../child-profile-core";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient file lock
  }
});

describe("phase 1 migration on an old database", () => {
  it("adds gender/birth_date/appearance_json and preserves existing students as unset", () => {
    const db = getDb();
    const cols = (db.prepare("PRAGMA table_info(children)").all() as Array<{ name: string }>).map(
      (c) => c.name
    );
    expect(cols).toContain("gender");
    expect(cols).toContain("birth_date");
    expect(cols).toContain("appearance_json");
    const legacy = getChildById("kid-legacy");
    expect(legacy?.name).toBe("طالب قديم");
    expect(legacy?.gender).toBeNull();
    expect(legacy?.birth_date).toBeNull();
    expect(legacy?.age_years).toBeNull();
    expect(legacy?.appearance).toEqual({});
  });

  it("is idempotent on a second open", () => {
    expect(() => getDb()).not.toThrow();
    expect(getChildById("kid-legacy")?.gender).toBeNull();
  });
});

describe("gender derivation of رفيق/رفيقة with manual override kept", () => {
  it("new girl student derives رفيقة, manual change then stays", () => {
    const girl = createChild({
      parent_id: "parent-1",
      name: "طالبة جديدة",
      grade_level: "الصف الرابع الابتدائي",
      gender: "girl",
      birth_date: "2016-05-10",
      createStarterFolders: false,
    });
    expect(girl.gender).toBe("girl");
    expect(girl.birth_date).toBe("2016-05-10");
    expect(getDisplayPrefs(girl.id).character).toBe("girl");

    // Manual change wins afterwards...
    setDisplayPrefs(girl.id, { character: "boy" });
    expect(getDisplayPrefs(girl.id).character).toBe("boy");

    // ...including across unrelated profile edits (birth date only).
    updateChild(girl.id, { birth_date: "2016-05-11" });
    expect(getDisplayPrefs(girl.id).character).toBe("boy");

    // Changing gender itself re-derives.
    updateChild(girl.id, { gender: "boy" });
    expect(getDisplayPrefs(girl.id).character).toBe("boy");
    updateChild(girl.id, { gender: "girl" });
    expect(getDisplayPrefs(girl.id).character).toBe("girl");
  });

  it("filling gender once for a legacy student derives the character", () => {
    expect(getDisplayPrefs("kid-legacy").character).toBe("boy"); // old default, unset gender
    const updated = updateChild("kid-legacy", { gender: "girl", birth_date: "2014-01-15" });
    expect(updated?.gender).toBe("girl");
    expect(getDisplayPrefs("kid-legacy").character).toBe("girl");
  });

  it("clearing gender does not flip the character", () => {
    const updated = updateChild("kid-legacy", { gender: null, birth_date: null });
    expect(updated?.gender).toBeNull();
    expect(updated?.birth_date).toBeNull();
    expect(getDisplayPrefs("kid-legacy").character).toBe("girl");
  });
});

describe("birth date validation and computed age", () => {
  const today = new Date(2026, 11, 18); // 18 Dec 2026
  it("computes whole years, birthday-aware", () => {
    expect(ageYearsFromBirthDate("2014-12-18", today)).toBe(12);
    expect(ageYearsFromBirthDate("2014-12-19", today)).toBe(11);
    expect(ageYearsFromBirthDate("2016-05-10", today)).toBe(10);
    expect(ageYearsFromBirthDate(null, today)).toBeNull();
    expect(ageLabelAr("2016-05-10", today)).toBe("10 سنوات");
    expect(ageLabelAr("2012-01-01", today)).toBe("14 سنة");
  });

  it("rejects future, impossible and malformed dates; empty clears", () => {
    expect(normalizeBirthDate("", today)).toBeNull();
    expect(normalizeBirthDate(null, today)).toBeNull();
    expect(normalizeBirthDate("2015-03-04", today)).toBe("2015-03-04");
    expect(() => normalizeBirthDate("2027-01-01", today)).toThrow();
    expect(() => normalizeBirthDate("2015-02-30", today)).toThrow();
    expect(() => normalizeBirthDate("04/03/2015", today)).toThrow();
    expect(() =>
      createChild({ parent_id: "parent-1", name: "x", birth_date: "2999-01-01", createStarterFolders: false })
    ).toThrow();
    expect(() => updateChild("kid-legacy", { gender: "x" as never })).toThrow();
  });
});

describe("appearance_json storage", () => {
  it("round-trips known keys and rejects junk", () => {
    const updated = updateChild("kid-legacy", {
      appearance: { skinTone: "warm-2", hairStyle: "curly", glasses: "round" },
    });
    expect(updated?.appearance).toEqual({ skinTone: "warm-2", hairStyle: "curly", glasses: "round" });
    expect(normalizeAppearance('{"outfit":"school-blue","unknown":"x"}')).toEqual({
      outfit: "school-blue",
    });
    expect(() => normalizeAppearance({ skinTone: "a b c" })).toThrow();
    expect(() => normalizeAppearance("not json")).toThrow();
  });
});

describe("name suggestion is only a suggestion", () => {
  it("suggests for well-known names, stays silent otherwise", () => {
    expect(suggestGenderFromName("ريم محمد")).toBe("girl");
    expect(suggestGenderFromName("حازم")).toBe("boy");
    expect(suggestGenderFromName("طالب قديم")).toBeNull();
    expect(suggestGenderFromName("")).toBeNull();
  });
});

describe("profile fields UI", () => {
  it("shows suggestion chip (not auto-applied) and computed age", () => {
    const html = renderToStaticMarkup(
      React.createElement(ChildProfileFields, {
        idPrefix: "t",
        name: "ريم محمد",
        gender: null,
        birthDate: "2016-05-10",
        onGenderChange: () => {},
        onBirthDateChange: () => {},
      })
    );
    expect(html).toContain("اقتراح من الاسم: بنت");
    expect(html).toContain("الطالب ولد ولا بنت؟");
    expect(html).toContain("العمر:");
    expect(html).toContain('data-testid="t-birth-date"');
  });
});
