/**
 * Foundation subjects ("تأسيس اللغة الإنجليزية" + "تأسيس الرياضيات"):
 * one shared library (`lib:foundation`, see grades.ts) that every child can
 * open regardless of grade. Stable folder ids so the seed, the folder page
 * (times-tables entry point) and tests all agree without a schema change.
 */

export const FOUNDATION_ROOT_ID = "foundation-root";
export const FOUNDATION_ENGLISH_SUBJECT_ID = "foundation-english";
export const FOUNDATION_MATH_SUBJECT_ID = "foundation-math";

export function isFoundationMathSubjectId(folderId: string | null | undefined): boolean {
  return folderId === FOUNDATION_MATH_SUBJECT_ID;
}
