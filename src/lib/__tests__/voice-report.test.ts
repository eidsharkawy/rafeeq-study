import { describe, expect, it, vi } from "vitest";
import {
  buildVoiceReportScript,
  parentMayHearChildReport,
  synthesizeWithFallback,
  voiceReportCacheKey,
} from "../voice-report-core";
import type { ChildWeeklyReport } from "../weekly-parent-report";

function fixture(partial: Partial<ChildWeeklyReport> = {}): ChildWeeklyReport {
  return {
    child: { id: "ch-4b858222", name: "حازم الشرقاوي", avatar: "🦁", gradeLevel: "الصف الثاني الإعدادي" },
    week: { from: "2026-12-05", to: "2026-12-08", weekEnd: "2026-12-11", isCurrent: true, label: "من السبت 2026-12-05 إلى الثلاثاء 2026-12-08" },
    totals: {
      minutes: 95,
      sessions: 6,
      activeDays: 4,
      accuracy: 78,
      previousMinutes: 60,
      previousSessions: 4,
      previousAccuracy: 70,
    },
    daily: [],
    subjects: [
      { key: "math", name: "الرياضيات", subjectType: "math", minutes: 40, sessions: 3, accuracy: 92, correct: 23, total: 25, wordAttempts: 0, wordAccuracy: null, activeDays: 3 },
      { key: "sci", name: "العلوم", subjectType: "science", minutes: 30, sessions: 2, accuracy: 55, correct: 11, total: 20, wordAttempts: 0, wordAccuracy: null, activeDays: 2 },
    ],
    weakestUnits: [
      { folderId: "u1", unit: "الطاقة", subject: "العلوم", accuracy: 50, sessions: 2, questions: 20, weak: true },
    ],
    mastered: { words: 5, cards: 3, timesTables: [7], wordSamples: [], bySubject: [] },
    recommendedReview: [{ type: "unit", text: "مراجعة «الطاقة» (العلوم): نتيجتها 50٪ هذا الأسبوع.", folderId: "u1" }],
    parentQuizzes: [{ title: "اختبار علوم", subject: "العلوم", score: 8, total: 10, pct: 80, late: false, finishedAt: "2026-12-07T10:00:00.000Z" }],
    studyPlan: null,
    kg: null,
    scienceLab: null,
    digest: "",
    ...partial,
  };
}

describe("buildVoiceReportScript", () => {
  it("speaks real activity, strengths, weak spots and finals progress for Hazem", () => {
    const script = buildVoiceReportScript(fixture(), {
      weakWords: ["photosynthesis", "energy"],
      weakTables: [8],
      mockExams: 2,
      xp: 140,
      finals: { enabled: true, doneDays: 3, totalDays: 12, nextSubject: "العلوم" },
    });
    expect(script).toContain("حازم");
    expect(script).toContain("95 دقيقة");
    expect(script).toContain("6 جلسة");
    expect(script).toContain("78 في المية");
    expect(script).toContain("أكتر من الأسبوع اللي فات بـ35 دقيقة");
    expect(script).toContain("الرياضيات بدقة 92 في المية");
    expect(script).toContain("وحدة الطاقة في العلوم");
    expect(script).toContain("photosynthesis");
    expect(script).toContain("جدول 8");
    expect(script).toContain("2 امتحان محاكاة");
    expect(script).toContain("خطة مراجعة النهائي: خلّص 3 من 12 يوم");
    expect(script).toContain("الخطوة الجاية المقترحة");
    // ~1-2 minutes spoken: bounded, not a data dump
    expect(script.length).toBeLessThan(1600);
    expect(script.length).toBeGreaterThan(300);
  });

  it("per-child: Hudhaifa's script names him and his own numbers only", () => {
    const script = buildVoiceReportScript(
      fixture({
        child: { id: "child-default", name: "حذيفه الشرقاوي", avatar: "🐯", gradeLevel: "الصف الرابع الابتدائي" },
        totals: { minutes: 30, sessions: 3, activeDays: 2, accuracy: 88, previousMinutes: 30, previousSessions: 3, previousAccuracy: 80 },
      })
    );
    expect(script).toContain("حذيفه");
    expect(script).not.toContain("حازم");
    expect(script).toContain("30 دقيقة");
    expect(script).toContain("نفس وقت مذاكرة الأسبوع اللي فات");
  });

  it("empty week: honest script, no invented activity", () => {
    const script = buildVoiceReportScript(
      fixture({
        totals: { minutes: 0, sessions: 0, activeDays: 0, accuracy: null, previousMinutes: 45, previousSessions: 5, previousAccuracy: 75 },
        subjects: [],
        weakestUnits: [],
        mastered: { words: 0, cards: 0, timesTables: [], wordSamples: [], bySubject: [] },
        parentQuizzes: [],
        recommendedReview: [{ type: "general", text: "لا توجد مذاكرة مسجلة هذا الأسبوع." }],
      })
    );
    expect(script).toContain("مفيش مذاكرة مسجلة");
    expect(script).toContain("الأسبوع اللي قبله كان فيه 5 جلسة");
    expect(script).not.toContain("أقوى حاجة");
    expect(script).not.toContain("أتقن");
  });

  it("past week is announced as a previous week", () => {
    const r = fixture();
    r.week = { ...r.week, isCurrent: false };
    expect(buildVoiceReportScript(r)).toContain("أسبوع سابق");
  });
});

describe("voiceReportCacheKey", () => {
  it("is stable for same child+week+script and changes with data, child or week", () => {
    const a = voiceReportCacheKey("ch-4b858222", "2026-12-05", "نص التقرير");
    expect(voiceReportCacheKey("ch-4b858222", "2026-12-05", "نص التقرير")).toBe(a);
    expect(voiceReportCacheKey("ch-4b858222", "2026-12-05", "نص مختلف")).not.toBe(a);
    expect(voiceReportCacheKey("child-default", "2026-12-05", "نص التقرير")).not.toBe(a);
    expect(voiceReportCacheKey("ch-4b858222", "2026-11-28", "نص التقرير")).not.toBe(a);
    expect(a).toMatch(/^[a-f0-9]{40}$/);
  });
});

describe("parentMayHearChildReport (ownership)", () => {
  it("only the owning parent may hear the report", () => {
    expect(parentMayHearChildReport("parent-1", "parent-1")).toBe(true);
    expect(parentMayHearChildReport("parent-2", "parent-1")).toBe(false);
    expect(parentMayHearChildReport(null, "parent-1")).toBe(false);
    expect(parentMayHearChildReport("parent-1", null)).toBe(false);
    expect(parentMayHearChildReport(undefined, undefined)).toBe(false);
    expect(parentMayHearChildReport("", "")).toBe(false);
  });
});

describe("synthesizeWithFallback (TTS failure handling)", () => {
  const big = Buffer.alloc(5000, 1);
  it("uses the first provider that returns real audio", async () => {
    const second = vi.fn(async () => big);
    const out = await synthesizeWithFallback("نص", [
      { name: "edge-neural", synthesize: async () => big },
      { name: "elevenlabs", synthesize: second },
    ]);
    expect(out?.provider).toBe("edge-neural");
    expect(second).not.toHaveBeenCalled();
  });

  it("falls back on throw, null and too-small buffers", async () => {
    const out = await synthesizeWithFallback("نص", [
      { name: "edge-neural", synthesize: async () => { throw new Error("edge down"); } },
      { name: "elevenlabs", synthesize: async () => big },
    ]);
    expect(out?.provider).toBe("elevenlabs");

    const out2 = await synthesizeWithFallback("نص", [
      { name: "edge-neural", synthesize: async () => Buffer.alloc(10) },
      { name: "elevenlabs", synthesize: async () => null },
    ]);
    expect(out2).toBeNull();
  });

  it("returns null when every provider fails (caller shows honest error)", async () => {
    const out = await synthesizeWithFallback("نص", [
      { name: "edge-neural", synthesize: async () => null },
      { name: "elevenlabs", synthesize: async () => { throw new Error("quota"); } },
    ]);
    expect(out).toBeNull();
  });
});
