/**
 * Ownership resolvers (child/parent owner of any content row), extracted from db.ts (Wonder audit A7, round 3).
 * db.ts re-exports every function here, so existing imports from
 * "@/lib/db" keep working unchanged. This module must only depend on
 * getDb/types and pure helpers — never on db.ts internals.
 */
import { getDb } from "./db";

export function getQuestionOwnerChildId(questionId: string): string | null {
  const row = getDb()
    .prepare("SELECT f.child_id AS child_id FROM questions q JOIN folders f ON q.folder_id = f.id WHERE q.id = ?")
    .get(questionId) as { child_id: string } | undefined;
  return row ? row.child_id : null;
}

/** Subject of a folder, read from the nearest ancestor (or itself) that has one. */
export function getFolderSubjectType(folderId: string): string {
  const db = getDb();
  let id: string | null = folderId;
  for (let i = 0; id && i < 8; i++) {
    const row = db.prepare("SELECT parent_id, subject_type FROM folders WHERE id = ?").get(id) as
      | { parent_id: string | null; subject_type: string | null }
      | undefined;
    if (!row) return "";
    if (row.subject_type && row.subject_type !== "other") return row.subject_type;
    id = row.parent_id;
  }
  return "";
}

export function getFolderOwnerChildId(folderId: string): string | null {
  const db = getDb();
  const row = db.prepare("SELECT child_id FROM folders WHERE id = ?").get(folderId) as
    | { child_id: string }
    | undefined;
  return row ? row.child_id : null;
}

export function getWordOwnerChildId(wordId: string): string | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT f.child_id AS child_id
       FROM vocab_words w
       JOIN folders f ON w.folder_id = f.id
       WHERE w.id = ?`
    )
    .get(wordId) as { child_id: string } | undefined;
  return row ? row.child_id : null;
}

export function getCardOwnerChildId(cardId: string): string | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT f.child_id AS child_id
       FROM study_cards c
       JOIN folders f ON c.folder_id = f.id
       WHERE c.id = ?`
    )
    .get(cardId) as { child_id: string } | undefined;
  return row ? row.child_id : null;
}

export function getChildOwnerParentId(childId: string): string | null {
  const db = getDb();
  const row = db.prepare("SELECT parent_id FROM children WHERE id = ?").get(childId) as
    | { parent_id?: string | null }
    | undefined;
  return row ? row.parent_id || "parent-owner" : null;
}

export function getFolderOwnerParentId(folderId: string): string | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT c.parent_id AS parent_id
       FROM folders f
       JOIN children c ON f.child_id = c.id
       WHERE f.id = ?`
    )
    .get(folderId) as { parent_id?: string | null } | undefined;
  return row ? row.parent_id || "parent-owner" : null;
}

export function getWordOwnerParentId(wordId: string): string | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT c.parent_id AS parent_id
       FROM vocab_words w
       JOIN folders f ON w.folder_id = f.id
       JOIN children c ON f.child_id = c.id
       WHERE w.id = ?`
    )
    .get(wordId) as { parent_id?: string | null } | undefined;
  return row ? row.parent_id || "parent-owner" : null;
}

export function getCardOwnerParentId(cardId: string): string | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT c.parent_id AS parent_id
       FROM study_cards sc
       JOIN folders f ON sc.folder_id = f.id
       JOIN children c ON f.child_id = c.id
       WHERE sc.id = ?`
    )
    .get(cardId) as { parent_id?: string | null } | undefined;
  return row ? row.parent_id || "parent-owner" : null;
}

export function getQuestionOwnerParentId(questionId: string): string | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT c.parent_id AS parent_id
       FROM questions q
       JOIN folders f ON q.folder_id = f.id
       JOIN children c ON f.child_id = c.id
       WHERE q.id = ?`
    )
    .get(questionId) as { parent_id?: string | null } | undefined;
  return row ? row.parent_id || "parent-owner" : null;
}

export function resolveChildId(requestedId?: string | null, parentId?: string): string {
  const db = getDb();
  if (requestedId) {
    const found = parentId
      ? (db
          .prepare("SELECT id FROM children WHERE id = ? AND parent_id = ?")
          .get(requestedId, parentId) as { id: string } | undefined)
      : (db.prepare("SELECT id FROM children WHERE id = ?").get(requestedId) as
          | { id: string }
          | undefined);
    if (found) return found.id;
  }
  if (parentId) {
    const first = db
      .prepare("SELECT id FROM children WHERE parent_id = ? ORDER BY sort_order ASC, created_at ASC LIMIT 1")
      .get(parentId) as { id: string } | undefined;
    return first?.id || "";
  }
  const first = db
    .prepare("SELECT id FROM children ORDER BY sort_order ASC, created_at ASC LIMIT 1")
    .get() as { id: string } | undefined;
  return first?.id || "child-default";
}
