import { getDb, invalidateFoldersCache } from "./db";
import {
  OTHER_SOURCES_DESCRIPTION,
  OTHER_SOURCES_UNIT_NAME,
} from "./other-sources-core";
import type { Folder } from "./types";

export {
  OTHER_SOURCES_DESCRIPTION,
  OTHER_SOURCES_UNIT_NAME,
  OTHER_SOURCES_VALUE,
} from "./other-sources-core";

/**
 * «المصادر الأخرى»: a standalone extra unit inside a subject/book that collects
 * sources the parent adds later (camera pages, PDF/images/text) so the student
 * can focus on them alone, without merging them into the book's original units.
 * Created lazily on the first extra upload; never created empty.
 */

function folderById(id: string): Folder | null {
  const row = getDb().prepare("SELECT * FROM folders WHERE id = ?").get(id) as
    | Folder
    | undefined;
  return row || null;
}

/** Walk up from any folder (subject, unit, or nested lesson) to its subject/book. */
export function findSubjectAncestor(folderId: string): Folder | null {
  let cur = folderById(folderId);
  const guard = new Set<string>();
  while (cur && !guard.has(cur.id)) {
    if (cur.kind === "subject") return cur;
    guard.add(cur.id);
    cur = cur.parent_id ? folderById(cur.parent_id) : null;
  }
  return null;
}

export function otherSourcesUnitId(subjectId: string): string {
  return `fld-other-${subjectId}`;
}

export function isOtherSourcesUnit(folder: Pick<Folder, "id" | "name" | "parent_id">): boolean {
  if (!folder.parent_id) return false;
  return folder.id === otherSourcesUnitId(folder.parent_id) || folder.name === OTHER_SOURCES_UNIT_NAME;
}

/** Existing «المصادر الأخرى» unit of a subject, or null (never creates). */
export function findOtherSourcesUnit(subjectId: string): Folder | null {
  const db = getDb();
  const byId = folderById(otherSourcesUnitId(subjectId));
  if (byId && byId.parent_id === subjectId) return byId;
  const byName = db
    .prepare(
      "SELECT * FROM folders WHERE parent_id = ? AND kind = 'unit' AND name = ? ORDER BY created_at ASC LIMIT 1"
    )
    .get(subjectId, OTHER_SOURCES_UNIT_NAME) as Folder | undefined;
  return byName || null;
}

/**
 * Ensure the «المصادر الأخرى» unit exists for the subject that owns `folderId`
 * (which may be the subject itself, one of its units, or a nested lesson).
 * Returns the unit, or null when the folder has no subject ancestor (e.g. a grade).
 */
export function ensureOtherSourcesUnit(folderId: string): Folder | null {
  const subject = findSubjectAncestor(folderId);
  if (!subject) return null;

  const existing = findOtherSourcesUnit(subject.id);
  if (existing) return existing;

  const db = getDb();
  const maxOrder = db
    .prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM folders WHERE parent_id = ?")
    .get(subject.id) as { m: number };
  const id = otherSourcesUnitId(subject.id);
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO folders
       (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at)
     VALUES (?, ?, ?, ?, 'unit', ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    subject.id,
    subject.child_id || "child-default",
    OTHER_SOURCES_UNIT_NAME,
    subject.subject_type,
    subject.grade_level || "",
    subject.color || "#2457A7",
    subject.icon || "book",
    OTHER_SOURCES_DESCRIPTION,
    Number(maxOrder.m) + 1,
    now
  );
  invalidateFoldersCache();
  return findOtherSourcesUnit(subject.id);
}

/**
 * Resolve where an added source should land: the «المصادر الأخرى» unit when
 * `otherSources` is set, otherwise the explicitly chosen folder itself.
 */
export function resolveSourceTargetFolder(folderId: string, otherSources: boolean): Folder | null {
  if (!otherSources) return folderById(folderId);
  return ensureOtherSourcesUnit(folderId);
}
