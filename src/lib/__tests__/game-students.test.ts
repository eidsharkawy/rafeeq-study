import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-game-students-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const studentCookieJar = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "rafeeq_student_session" && studentCookieJar.token
        ? { value: studentCookieJar.token }
        : undefined,
  }),
}));

import { createStudentSessionToken } from "../auth";
import {
  ageBandForChild,
  assertValidAppearanceIds,
  firstNameOf,
  resolveAppearance,
} from "../child-profile-core";
import { closeDb, createChild, getChildPasswordVersion, getDb, updateChild } from "../db";
import { gameFamilyForChild, MAX_COURTYARD_SIBLINGS } from "../game-students";
import { GET as getGolden } from "../../app/api/game3d/golden/route";
import { GET as getSession } from "../../app/api/game3d/session/route";
import { PATCH as patchMe } from "../../app/api/children/me/route";
import { StudentAppearanceAvatar } from "../../components/StudentAppearanceAvatar";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient file lock
  }
});

const TODAY = new Date(2026, 11, 18); // 18 Dec 2026

describe("appearance catalog + age band (phases 2/3 core)", () => {
  it("resolves defaults by gender and falls back on unknown legacy ids", () => {
    expect(resolveAppearance({}, "girl")).toMatchObject({ hairStyle: "long", outfit: "coral" });
    expect(resolveAppearance({}, "boy")).toMatchObject({ hairStyle: "short", outfit: "teal" });
    expect(resolveAppearance({ skinTone: "warm-2", glasses: "round" }, "boy")).toMatchObject({
      skinTone: "light",
      glasses: "round",
    });
    expect(() => assertValidAppearanceIds({ outfit: "teal" })).not.toThrow();
    expect(() => assertValidAppearanceIds({ outfit: "neon-x" })).toThrow();
  });

  it("age band comes from birth date, else grade stage — never exact age out", () => {
    expect(ageBandForChild("2021-06-01", "KG2", TODAY)).toBe("small"); // 5
    expect(ageBandForChild("2017-06-01", "", TODAY)).toBe("medium"); // 9
    expect(ageBandForChild("2013-06-01", "", TODAY)).toBe("large"); // 13
    expect(ageBandForChild(null, "KG1", TODAY)).toBe("small");
    expect(ageBandForChild(null, "الصف الثاني الابتدائي", TODAY)).toBe("small");
    expect(ageBandForChild(null, "الصف الرابع الابتدائي", TODAY)).toBe("medium");
    expect(ageBandForChild(null, "الصف الثاني الإعدادي", TODAY)).toBe("large");
    expect(ageBandForChild(null, "", TODAY)).toBe("medium");
    expect(firstNameOf("حازم عيد الشرقاوي")).toBe("حازم");
  });

  it("site avatar renders the chosen appearance", () => {
    const html = renderToStaticMarkup(
      React.createElement(StudentAppearanceAvatar, {
        gender: "girl",
        appearance: { hairStyle: "bun", glasses: "round", outfit: "pink" },
        label: "ريم",
      })
    );
    expect(html).toContain('data-testid="student-appearance-avatar"');
    expect(html).toContain("bun");
    expect(html).toContain("round");
    expect(html).toContain("pink");
  });
});

describe("family payload for the courtyard", () => {
  it("sends first name + gender + age band + appearance + level only, same family, capped", () => {
    const player = createChild({
      parent_id: "fam-1",
      name: "حازم عيد الشرقاوي",
      grade_level: "الصف الثاني الإعدادي",
      gender: "boy",
      birth_date: "2013-03-04",
      appearance: { hairStyle: "spiky", outfit: "blue", glasses: "square" },
      createStarterFolders: false,
    });
    createChild({
      parent_id: "fam-1",
      name: "ريم عيد الشرقاوي",
      grade_level: "الصف الثاني الإعدادي",
      gender: "girl",
      birth_date: "2013-09-10",
      appearance: { hairStyle: "ponytail", outfit: "purple" },
      createStarterFolders: false,
    });
    createChild({
      parent_id: "fam-1",
      name: "مصعب عيد",
      grade_level: "KG1",
      gender: "boy",
      birth_date: "2021-01-20",
      createStarterFolders: false,
    });
    // Another family's child must never appear
    createChild({
      parent_id: "fam-2",
      name: "غريب آخر",
      grade_level: "الصف الرابع الابتدائي",
      gender: "boy",
      createStarterFolders: false,
    });
    // Level from XP: 250 XP -> level 3
    const db = getDb();
    db.prepare(
      "INSERT INTO xp_events (child_id, kind, xp, ref, day, created_at) VALUES (?, 'test', 250, 't1', '2026-12-18', ?)"
    ).run(player.id, new Date().toISOString());

    const fam = gameFamilyForChild(player.id, TODAY)!;
    expect(fam.player).toMatchObject({
      name: "حازم",
      gender: "boy",
      ageBand: "large",
      level: 3,
      isPlayer: true,
    });
    expect(fam.player.appearance).toMatchObject({ hairStyle: "spiky", outfit: "blue", glasses: "square" });
    expect(fam.siblings.map((s) => s.name)).toEqual(["ريم", "مصعب"]);
    expect(fam.siblings[0]).toMatchObject({ gender: "girl", ageBand: "large" });
    expect(fam.siblings[0].appearance.hairStyle).toBe("ponytail");
    expect(fam.siblings[1].ageBand).toBe("small");

    const json = JSON.stringify(fam);
    for (const forbidden of ["2013-03-04", "الشرقاوي", "birth_date", "username", "parent_id", "fam-1", "غريب"]) {
      expect(json).not.toContain(forbidden);
    }
    expect(gameFamilyForChild("no-such-child", TODAY)).toBeNull();
  });

  it("caps siblings at the courtyard limit", () => {
    const player = createChild({
      parent_id: "fam-big",
      name: "الأكبر واحد",
      grade_level: "الصف السادس الابتدائي",
      gender: "boy",
      createStarterFolders: false,
    });
    for (let i = 0; i < MAX_COURTYARD_SIBLINGS + 3; i++) {
      createChild({
        parent_id: "fam-big",
        name: `أخ${i} عيلة`,
        grade_level: "الصف الرابع الابتدائي",
        gender: i % 2 ? "girl" : "boy",
        createStarterFolders: false,
      });
    }
    expect(gameFamilyForChild(player.id, TODAY)!.siblings).toHaveLength(MAX_COURTYARD_SIBLINGS);
  });
});

describe("game APIs + editor save", () => {
  it("golden/session include family with first name only; editor save validates ids", async () => {
    const db = getDb();
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO children (id, parent_id, name, grade_level, avatar, color, sort_order, username, password_hash, password_salt, gender, birth_date, appearance_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(
      "kid-api-1", "fam-api", "سلمى أحمد علي", "الصف الرابع الابتدائي", "owl", "#146B5E", 1,
      "salma-login", "test-hash-api-1", "test-salt-api-1", "girl", "2016-05-10",
      JSON.stringify({ hairStyle: "curly", outfit: "yellow" }), now
    );
    db.prepare(
      "INSERT INTO children (id, parent_id, name, grade_level, avatar, color, sort_order, gender, birth_date, appearance_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run("kid-api-2", "fam-api", "عمر أحمد", "الصف الأول الابتدائي", "lion", "#146B5E", 2, "boy", "2019-02-01", "{}", now);

    const pv = getChildPasswordVersion("kid-api-1");
    studentCookieJar.token = createStudentSessionToken("kid-api-1", pv!);
    try {
      for (const get of [getGolden, getSession]) {
        const res = await get(new Request("http://localhost/api/game3d/x"));
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.student.name).toBe("سلمى");
        expect(body.family.player).toMatchObject({ name: "سلمى", gender: "girl", ageBand: "medium" });
        expect(body.family.player.appearance).toMatchObject({ hairStyle: "curly", outfit: "yellow" });
        expect(body.family.siblings.map((s: { name: string }) => s.name)).toEqual(["عمر"]);
        const json = JSON.stringify(body.family);
        for (const forbidden of ["2016-05-10", "salma-login", "أحمد علي", "birth_date", "username"]) {
          expect(json).not.toContain(forbidden);
        }
      }

      // Editor save (site + in-game share this endpoint): valid ids stick
      const okRes = await patchMe(
        new Request("http://localhost/api/children/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            appearance: {
              skinTone: "tan", hairStyle: "bun", hairColor: "red",
              eyes: "green", glasses: "sunglasses", outfit: "pink",
            },
          }),
        })
      );
      expect(okRes.status).toBe(200);
      expect(gameFamilyForChild("kid-api-1", TODAY)!.player.appearance).toEqual({
        skinTone: "tan", hairStyle: "bun", hairColor: "red",
        eyes: "green", glasses: "sunglasses", outfit: "pink",
      });
      // Sibling sees the new look on next entry (same family payload)
      expect(gameFamilyForChild("kid-api-2", TODAY)!.siblings[0].appearance.outfit).toBe("pink");

      // Unknown ids are rejected and nothing changes
      const badRes = await patchMe(
        new Request("http://localhost/api/children/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ appearance: { outfit: "invisible" } }),
        })
      );
      expect(badRes.status).toBe(400);
      expect(gameFamilyForChild("kid-api-1", TODAY)!.player.appearance.outfit).toBe("pink");
    } finally {
      studentCookieJar.token = "";
    }
  });

  it("appearance survives unrelated profile edits", () => {
    const kid = createChild({
      parent_id: "fam-keep",
      name: "نور الدين",
      grade_level: "الصف الخامس الابتدائي",
      gender: "boy",
      appearance: { outfit: "red", glasses: "round" },
      createStarterFolders: false,
    });
    updateChild(kid.id, { birth_date: "2015-01-01" });
    expect(gameFamilyForChild(kid.id, TODAY)!.player.appearance).toMatchObject({
      outfit: "red",
      glasses: "round",
    });
  });
});
