import type { QuizTemplateInput } from "@/lib/teacher-classes";

/** Shared quiz-template body parsing for schedules + competitions. */
export function quizTemplateFromBody(b: Record<string, unknown>): QuizTemplateInput {
  return {
    subjectId: String(b.subject_id || ""),
    unitIds: Array.isArray(b.unit_ids) ? b.unit_ids.map(String).slice(0, 80) : [],
    bankCount: Number(b.bank_count) || 0,
    custom: Array.isArray(b.custom)
      ? (b.custom as Array<Record<string, unknown>>).slice(0, 30).map((c) => ({
          prompt: String(c.prompt || ""),
          options: Array.isArray(c.options) ? c.options.map(String).slice(0, 8) : [],
          correct: Number(c.correct),
          explanation: typeof c.explanation === "string" ? c.explanation : "",
        }))
      : [],
    timeLimitMin:
      b.time_limit_min === null || b.time_limit_min === undefined || b.time_limit_min === ""
        ? null
        : Number(b.time_limit_min),
  };
}
