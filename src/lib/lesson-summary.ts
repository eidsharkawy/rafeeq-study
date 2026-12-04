import { getCardsByFolder, getDb, getQuestionsByFolder, getSourcesByFolder } from "./db";
import {
  buildLessonContext,
  parseSourceChunks,
  pickSourceChunks,
  SUMMARY_SUBJECTS,
  type SummarySourceChunk,
} from "./lesson-summary-core";
import type { Folder } from "./types";

/** Folders that get a summary panel: lesson-level folders of a supported subject. */
export function folderSupportsSummary(folder: Pick<Folder, "kind" | "subject_type">): boolean {
  return folder.kind === "unit" && (SUMMARY_SUBJECTS as readonly string[]).includes(folder.subject_type);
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
  const contextText = buildLessonContext({ cards, questions, chunks: picked });
  return { contextText, chars: contextText.length };
}
