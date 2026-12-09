import { getAllChildren, getChildOwnerParentId } from "./db";
import { getMistakeNotebook } from "./eight-ideas";
import { getChildWeeklyReport, resolveWeek } from "./weekly-parent-report";
import { buildOnePageReport, type OnePageReport } from "./weekly-report-print-core";

/**
 * تقرير ولي أمر أسبوعي — صفحة واحدة لكل طفل (idea 8), server side.
 * Reuses the existing weekly report + mistake notebook; ownership is
 * enforced here as well as in the route (a child only ever appears in
 * their own parent's report). No new tables.
 */

export function getOnePageReportForChild(
  parentId: string,
  childId: string,
  week?: string | null
): OnePageReport | null {
  if (getChildOwnerParentId(childId) !== parentId) return null;
  const report = getChildWeeklyReport(childId, resolveWeek(week));
  if (!report) return null;
  const mistakes = getMistakeNotebook(childId).open.map((m) => ({
    subject: m.subject_name,
    prompt: m.question.prompt,
    correctAnswer: m.correct_answer,
    wrongCount: m.wrong_count,
  }));
  return buildOnePageReport(report, mistakes);
}

/** One page per child for every child of this parent (and nobody else's). */
export function getOnePageReportsForParent(
  parentId: string,
  week?: string | null
): OnePageReport[] {
  return getAllChildren(parentId)
    .map((child) => getOnePageReportForChild(parentId, child.id, week))
    .filter((r): r is OnePageReport => r !== null);
}
