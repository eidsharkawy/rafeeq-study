import { getChildById } from "./db";
import { getMockExam } from "./learning";
import { buildAnswerSheet, type AnswerSheet } from "./mock-exam-core";

/**
 * ورقة إجابة الامتحان المحاكي: the finished exam as a printable/displayable
 * answer sheet — every question with the child's answer, the correct one,
 * the mark for that question, and the final score + تقدير.
 *
 * Read-only and built on top of the existing mock exam (getMockExam): no new
 * tables, no parallel exam. Only a finished exam has a sheet; an active one
 * returns null so correct answers can never leak mid-exam. Ownership is the
 * caller's job exactly like the exam routes: pass the resolved childId
 * (student session, or a parent scoped to their own child).
 */
export interface MockExamAnswerSheet {
  examId: string;
  title: string;
  childName: string;
  gradeLevel: string;
  startedAt: string;
  finishedAt: string | null;
  durationSec: number;
  timeLimitSec: number;
  timedOut: boolean;
  xp: number;
  sheet: AnswerSheet;
}

export function getMockExamAnswerSheet(childId: string, examId: string): MockExamAnswerSheet | null {
  const exam = getMockExam(childId, examId);
  if (!exam || exam.status !== "done" || !("report" in exam) || !exam.report) return null;
  const review = Array.isArray(exam.report.review) ? exam.report.review : [];
  const child = getChildById(childId);
  return {
    examId: exam.id,
    title: exam.title,
    childName: child?.name || "",
    gradeLevel: child?.grade_level || "",
    startedAt: exam.started_at,
    finishedAt: exam.finished_at,
    durationSec: exam.duration_sec ?? 0,
    timeLimitSec: exam.time_limit_sec,
    timedOut: Boolean(exam.report.timedOut),
    xp: Number(exam.report.xp || 0),
    sheet: buildAnswerSheet(review),
  };
}
