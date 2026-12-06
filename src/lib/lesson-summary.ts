import { getCardsByFolder, getDb, getQuestionsByFolder, getSourcesByFolder, getWordsByFolder } from "./db";
import {
  buildLessonContext,
  parseSourceChunks,
  pickSourceChunks,
  resolveSummaryKind,
  SUMMARY_SUBJECTS,
  type SummaryKind,
  type SummarySourceChunk,
} from "./lesson-summary-core";
import type { Folder } from "./types";

/** Folders that get a summary panel: lesson-level folders of a supported subject. */
export function folderSupportsSummary(folder: Pick<Folder, "kind" | "subject_type">): boolean {
  return folder.kind === "unit" && (SUMMARY_SUBJECTS as readonly string[]).includes(folder.subject_type);
}

/** True when a folder has direct cards, questions, vocabulary, or non-empty source text. */
export function folderHasDirectStudyItems(folderId: string): boolean {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT (
        EXISTS(SELECT 1 FROM study_cards WHERE folder_id = ?) OR
        EXISTS(SELECT 1 FROM questions WHERE folder_id = ?) OR
        EXISTS(SELECT 1 FROM vocab_words WHERE folder_id = ?) OR
        EXISTS(SELECT 1 FROM lesson_sources WHERE folder_id = ? AND TRIM(COALESCE(summary_text, '')) != '')
      ) AS has_items`
    )
    .get(folderId, folderId, folderId, folderId) as { has_items: number } | undefined;
  return Boolean(row?.has_items);
}

/** Summary kind of a folder: its subject type, with religion told apart by the subject folder's name. */
export function summaryKindForFolder(folder: Pick<Folder, "id" | "name" | "subject_type" | "parent_id">): SummaryKind {
  const db = getDb();
  let subjectName = folder.name;
  let cur: { id: string; name: string; kind: string; parent_id: string | null } | undefined = folder.parent_id
    ? (db.prepare("SELECT id, name, kind, parent_id FROM folders WHERE id = ?").get(folder.parent_id) as typeof cur)
    : undefined;
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    if (cur.kind === "subject") {
      subjectName = cur.name;
      break;
    }
    cur = cur.parent_id
      ? (db.prepare("SELECT id, name, kind, parent_id FROM folders WHERE id = ?").get(cur.parent_id) as typeof cur)
      : undefined;
  }
  return resolveSummaryKind(folder.subject_type, subjectName);
}

function ancestorSources(folderId: string): string[] {
  const db = getDb();
  const out: string[] = [];
  const seen = new Set<string>();
  let cur = db.prepare("SELECT parent_id FROM folders WHERE id = ?").get(folderId) as
    | { parent_id: string | null }
    | undefined;
  while (cur?.parent_id && !seen.has(cur.parent_id)) {
    seen.add(cur.parent_id);
    for (const s of getSourcesByFolder(cur.parent_id)) out.push(s.summary_text || "");
    cur = db.prepare("SELECT parent_id FROM folders WHERE id = ?").get(cur.parent_id) as
      | { parent_id: string | null }
      | undefined;
  }
  return out;
}

/** The lesson's own cards and questions plus the book-page summaries (own or parent unit's) that cover its pages. */
export function buildFolderSummaryContext(folderId: string): { contextText: string; chars: number } {
  const cards = getCardsByFolder(folderId, true);
  const questions = getQuestionsByFolder(folderId, true);
  const pages = [...cards, ...questions]
    .map((x) => x.source_page)
    .filter((n): n is number => typeof n === "number" && n > 0);
  const minPage = pages.length ? Math.min(...pages) : null;
  const maxPage = pages.length ? Math.max(...pages) : null;
  const texts = [...getSourcesByFolder(folderId).map((s) => s.summary_text || ""), ...ancestorSources(folderId)];
  const chunks: SummarySourceChunk[] = texts.flatMap((t) => parseSourceChunks(t));
  const picked = pickSourceChunks(chunks, minPage, maxPage);
  const vocab = getWordsByFolder(folderId, true).map((w) => ({
    word: w.word,
    meaning_ar: w.meaning_ar,
    example_en: w.example_en,
  }));
  const contextText = buildLessonContext({ cards, questions, chunks: picked, vocab });
  return { contextText, chars: contextText.length };
}
