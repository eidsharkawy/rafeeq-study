import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { honorVoiceCacheKey } from "../honor-voice-audio";
import { honorHighlights } from "../next-ten-core";
import { isFemaleHonorChild } from "../wow-core";

const root = process.cwd();

describe("honor board order + Phonon announcer", () => {
  it("cache fingerprint binds the exact spoken text and the Phonon voice", () => {
    const a = honorVoiceCacheKey("p1", "2026-12-12", "نص الإعلان");
    expect(a).toMatch(/^[a-f0-9]{40}$/);
    expect(honorVoiceCacheKey("p1", "2026-12-12", "نص الإعلان")).toBe(a);
    // Any script change (new order/numbers) is a new clip, never the old one.
    expect(honorVoiceCacheKey("p1", "2026-12-12", "نص آخر")).not.toBe(a);
    expect(honorVoiceCacheKey("p1", "2026-12-19", "نص الإعلان")).not.toBe(a);
  });

  it("announcer audio is Phonon-only with a pending state, no robot fallback", () => {
    const src = fs.readFileSync(path.join(root, "src/lib/honor-voice-audio.ts"), "utf8");
    expect(src).toContain("synthesizeBlocksWithPhonon");
    expect(src).toContain('state: "pending"');
    expect(src).not.toMatch(/edge|elevenlabs|openai/i);
    const page = fs.readFileSync(path.join(root, "src/app/honor-voice/page.tsx"), "utf8");
    expect(page).toContain("/api/learn/honor-voice");
    expect(page).not.toContain("useRafiqVoice");
  });

  it("honor board ranks by the family-competition week score", () => {
    const src = fs.readFileSync(path.join(root, "src/lib/next-ten.ts"), "utf8");
    const board = src.slice(src.indexOf("export function honorBoard"));
    expect(board).toContain("rankFamily");
    expect(board).toContain("competitionActivityFor");
    expect(board).toContain("scoreChildWeek");
    for (const page of ["src/app/honor/page.tsx", "src/app/honor-voice/page.tsx"]) {
      const src2 = fs.readFileSync(path.join(root, page), "utf8");
      expect(src2).toContain("المركز {rankLabel(c.rank)}");
      expect(src2).toContain("نتيجة الأسبوع {c.weekScore} من ١٠٠");
    }
  });

  it("feminine highlights and name detection for girls", () => {
    expect(isFemaleHonorChild({ name: "Reem" })).toBe(true);
    expect(isFemaleHonorChild({ name: "مريم" })).toBe(true);
    expect(isFemaleHonorChild({ name: "jana" })).toBe(true);
    expect(isFemaleHonorChild({ name: "حازم الشرقاوي" })).toBe(false);
    const h = honorHighlights({ answered: 932, accuracy: 90, activeDays: 5, badges: 10, streak: 8, female: true });
    expect(h[0]).toContain("جاوبت على 932");
    expect(h.join(" ")).toContain("ذاكرت في 5 أيام");
    expect(h.join(" ")).toContain("كسبت 10 شارة");
  });
});
