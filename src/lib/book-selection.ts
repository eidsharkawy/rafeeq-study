import {
  contentOwnerIdsForChild,
  getDb,
  getHiddenBookIds,
  getHiddenFolderIds,
  setBookHidden,
  setFolderHidden,
} from "./db";
import { listBooks } from "./homework-books";
import { normalizeBookName } from "./book-selection-core";

export { normalizeBookName };

/**
 * «اختيار كتبي»: each student picks which books show for them, grouped by
 * subject, with checkboxes. A "book" is a subject folder in the shared grade
 * library (e.g. «العلوم — الامتحان» and «العلوم — الأضواء» are two separate
 * books of the same subject) plus any library PDF that is not already the
 * cover of a subject folder. Unchecking stores a per-child hidden row only —
 * content and progress are never touched, and re-checking brings the book
 * back exactly as it was. Other students in the same grade are unaffected.
 */

export const BOOK_SUBJECT_LABELS: Record<string, string> = {
  arabic: "اللغة العربية",
  english: "اللغة الإنجليزية",
  math: "الرياضيات",
  science: "العلوم",
  social: "الدراسات الاجتماعية",
  religion: "التربية الدينية",
  other: "مواد تانية",
};

const SUBJECT_ORDER = ["arabic", "english", "math", "science", "social", "religion", "other"];

export interface BookChoice {
  /** folder id for subject books, homework_books id for library PDFs */
  id: string;
  kind: "subject" | "pdf";
  name: string;
  subjectType: string;
  selected: boolean;
  /** lessons/units inside (subject books) or pages (PDFs) */
  detailCount: number;
  coverUrl: string | null;
}

export interface BookChoiceGroup {
  subjectType: string;
  label: string;
  books: BookChoice[];
}

/**
 * Existing sibling subject books with the same (normalized) name under the
 * same parent — used to force a distinct name («العلوم — الأضواء») when a
 * second book for the same subject is uploaded, instead of a confusing twin.
 */
export function duplicateSubjectBookNames(input: {
  parentId: string | null;
  ownerId: string;
  name: string;
}): string[] {
  const key = normalizeBookName(input.name);
  if (!key) return [];
  const rows = getDb()
    .prepare(
      `SELECT name FROM folders
       WHERE kind = 'subject' AND child_id = ? AND parent_id IS ?`
    )
    .all(input.ownerId, input.parentId) as Array<{ name: string }>;
  return rows.filter((r) => normalizeBookName(r.name) === key).map((r) => r.name);
}

export function getBookSelection(childId: string): BookChoiceGroup[] {
  const db = getDb();
  const owners = contentOwnerIdsForChild(childId);
  const hiddenFolders = new Set(getHiddenFolderIds(childId));
  const hiddenBooks = new Set(getHiddenBookIds(childId));

  const subjects = db
    .prepare(
      `SELECT f.id, f.name, f.subject_type, f.cover_book_id,
              (SELECT COUNT(*) FROM folders c WHERE c.parent_id = f.id) AS children_count
       FROM folders f
       WHERE f.kind = 'subject' AND f.child_id IN (${owners.map(() => "?").join(",")})
       ORDER BY f.sort_order ASC, f.created_at ASC`
    )
    .all(...owners) as Array<{
    id: string;
    name: string;
    subject_type: string;
    cover_book_id: string;
    children_count: number;
  }>;

  const linkedBookIds = new Set(subjects.map((s) => s.cover_book_id).filter(Boolean));

  const choices: BookChoice[] = subjects.map((s) => ({
    id: s.id,
    kind: "subject" as const,
    name: s.name,
    subjectType: s.subject_type || "other",
    selected: !hiddenFolders.has(s.id),
    detailCount: Number(s.children_count || 0),
    coverUrl: s.cover_book_id
      ? `/api/books/${encodeURIComponent(s.cover_book_id)}/page/1?size=cover`
      : null,
  }));

  // Library PDFs that are not a subject book's cover get their own checkbox;
  // linked PDFs follow their subject book's checkbox (see listBooks).
  for (const b of listBooks(childId, { includeHidden: true })) {
    if (linkedBookIds.has(b.id)) continue;
    choices.push({
      id: b.id,
      kind: "pdf",
      name: b.title,
      subjectType: b.subject_type || "other",
      selected: !hiddenBooks.has(b.id),
      detailCount: Number(b.page_count || 0),
      coverUrl: `/api/books/${encodeURIComponent(b.id)}/page/1?size=cover`,
    });
  }

  const groups = new Map<string, BookChoice[]>();
  for (const c of choices) {
    const key = BOOK_SUBJECT_LABELS[c.subjectType] ? c.subjectType : "other";
    groups.set(key, [...(groups.get(key) || []), c]);
  }
  return [...groups.entries()]
    .sort((a, b) => SUBJECT_ORDER.indexOf(a[0]) - SUBJECT_ORDER.indexOf(b[0]))
    .map(([subjectType, books]) => ({
      subjectType,
      label: BOOK_SUBJECT_LABELS[subjectType] || subjectType,
      books,
    }));
}

/**
 * Apply one checkbox instantly for this child only. Returns false when the
 * id is not a book this child may choose (another grade's book, a unit…).
 */
export function setBookSelected(
  childId: string,
  kind: "subject" | "pdf",
  id: string,
  selected: boolean
): boolean {
  const groups = getBookSelection(childId);
  const found = groups.some((g) => g.books.some((b) => b.kind === kind && b.id === id));
  if (!found) return false;
  if (kind === "subject") setFolderHidden(childId, id, !selected);
  else setBookHidden(childId, id, !selected);
  return true;
}
