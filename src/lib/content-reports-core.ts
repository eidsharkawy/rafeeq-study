/**
 * "بلّغ عن خطأ": pure constants shared by the app. No imports, so db.ts can use the DDL
 * without a circular dependency.
 */

export const REPORT_ITEM_TYPES = ["question", "card", "word", "summary"] as const;
export type ReportItemType = (typeof REPORT_ITEM_TYPES)[number];

export const REPORT_REASONS = ["wrong_answer", "wrong_info", "spelling", "unclear", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_STATUSES = ["new", "open", "fixed", "dismissed"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  wrong_answer: "الإجابة غلط",
  wrong_info: "معلومة غلط",
  spelling: "خطأ إملائي",
  unclear: "مش واضح",
  other: "حاجة تانية",
};

export const REPORT_ITEM_LABELS: Record<ReportItemType, string> = {
  question: "سؤال",
  card: "بطاقة",
  word: "كلمة",
  summary: "ملخص درس",
};

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  new: "جديد (لم يُرسل لـ GitHub)",
  open: "مفتوح على GitHub",
  fixed: "تم الإصلاح",
  dismissed: "مرفوض / مغلق",
};

/**
 * Games for non-English subjects reuse the word-game shape with synthetic ids
 * (`card:<cardId>`, `q:<questionId>` from subject-games, and
 * `synth-w-…-<wordId>-<n>` / `synth-c-…-<cardId>-<n>` from quiz-builder).
 * A report must point at the real row, so resolve those back to the
 * underlying item type + id before labelling, sending, or looking it up.
 */
export function resolveReportTarget(
  itemType: ReportItemType,
  itemId: string
): { itemType: ReportItemType; itemId: string } {
  const id = (itemId || "").trim();
  if (id.startsWith("card:") && id.length > 5) return { itemType: "card", itemId: id.slice(5) };
  if (id.startsWith("q:") && id.length > 2) return { itemType: "question", itemId: id.slice(2) };
  if (id.startsWith("w:") && id.length > 2) return { itemType: "word", itemId: id.slice(2) };
  const synthWord = /^synth-w-(?:ena|aen|tf|fb)-(.+)-\d+$/.exec(id);
  if (synthWord) return { itemType: "word", itemId: synthWord[1] };
  const synthCard = /^synth-c-(?:tf|mcq)-(.+)-\d+$/.exec(id);
  if (synthCard) return { itemType: "card", itemId: synthCard[1] };
  return { itemType, itemId: id };
}

export const REPORT_MAX_NOTE_CHARS = 600;
export const REPORT_MAX_AUDIO_BYTES = 4 * 1024 * 1024;
export const REPORT_MAX_AUDIO_SECONDS = 60;
export const REPORT_HOURLY_LIMIT = 10;

export const CONTENT_REPORTS_DDL = `
  CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    item_type TEXT NOT NULL,
    item_id TEXT NOT NULL,
    library TEXT NOT NULL DEFAULT '',
    folder_id TEXT NOT NULL DEFAULT '',
    child_id TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT 'other',
    text TEXT NOT NULL DEFAULT '',
    audio_path TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'new',
    github_issue_number INTEGER,
    github_error TEXT NOT NULL DEFAULT '',
    item_snapshot TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_reports_child_created ON reports(child_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, created_at);
  CREATE INDEX IF NOT EXISTS idx_reports_item ON reports(item_type, item_id);
`;

export interface ContentReport {
  id: string;
  item_type: ReportItemType;
  item_id: string;
  library: string;
  folder_id: string;
  child_id: string;
  reason: ReportReason;
  text: string;
  has_audio: boolean;
  status: ReportStatus;
  github_issue_number: number | null;
  github_issue_url: string | null;
  github_error: string;
  item_snapshot: string;
  created_at: string;
  updated_at: string;
}
