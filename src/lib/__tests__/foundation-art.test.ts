import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  FOUNDATION_ENGLISH_SUBJECT_ID,
  FOUNDATION_MATH_SUBJECT_ID,
  FOUNDATION_UNIT_ART,
  TIMES_TABLES_ART,
  foundationArtForFolder,
} from "../foundation";
import englishMaterial from "../../../data-seed/foundation/english.json";
import mathMaterial from "../../../data-seed/foundation/math.json";

const ALL_ART = [...Object.values(FOUNDATION_UNIT_ART), TIMES_TABLES_ART];

describe("foundation unit artwork", () => {
  it("covers every English and math foundation unit folder id", () => {
    const englishIds = (englishMaterial as { units: Array<{ id: string }> }).units.map(
      (u) => `${FOUNDATION_ENGLISH_SUBJECT_ID}-${u.id}`
    );
    const mathIds = (mathMaterial as { units: Array<{ id: string }> }).units.map(
      (u) => `${FOUNDATION_MATH_SUBJECT_ID}-${u.id}`
    );
    expect(englishIds).toHaveLength(8);
    expect(mathIds).toHaveLength(6);
    for (const id of [...englishIds, ...mathIds]) {
      expect(foundationArtForFolder(id), id).not.toBeNull();
    }
    expect(Object.keys(FOUNDATION_UNIT_ART)).toHaveLength(14);
  });

  it("has 15 unique pictures (14 units + times tables), each on disk with Arabic alt", () => {
    expect(ALL_ART).toHaveLength(15);
    expect(new Set(ALL_ART.map((a) => a.src)).size).toBe(15);
    for (const art of ALL_ART) {
      expect(art.src).toMatch(/^\/foundation\/[a-z-]+\.svg$/);
      expect(art.altAr.trim().length).toBeGreaterThan(10);
      expect(art.altAr).toMatch(/[؀-ۿ]/);
      const file = path.join(process.cwd(), "public", art.src);
      expect(fs.existsSync(file), art.src).toBe(true);
      const svg = fs.readFileSync(file, "utf8");
      expect(svg).toContain('viewBox="0 0 400 300"');
      // No written words inside the pictures (nothing to render wrong);
      // the Arabic <title> is the accessible name only.
      expect(svg).not.toContain("<text");
      expect(svg.length).toBeLessThan(8_000);
    }
  });

  it("returns null for non-foundation folders", () => {
    expect(foundationArtForFolder("foundation-english")).toBeNull();
    expect(foundationArtForFolder("some-other-folder")).toBeNull();
    expect(foundationArtForFolder(null)).toBeNull();
    expect(foundationArtForFolder(undefined)).toBeNull();
  });
});
