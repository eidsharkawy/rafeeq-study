/** Client-safe helpers shared by the daily review, mock exam and challenges. */
export function normalizeAnswer(text: string): string {
  return String(text || "")
    .trim()
    .toLowerCase()
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[.,،؛;!?؟"'()]/g, "")
    .replace(/\s+/g, " ");
}

export function isRightAnswer(given: string, correct: string): boolean {
  return given !== "" && normalizeAnswer(given) === normalizeAnswer(correct);
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export interface PublicQuestion {
  id: string;
  question_type: string;
  prompt: string;
  options: string[];
}
