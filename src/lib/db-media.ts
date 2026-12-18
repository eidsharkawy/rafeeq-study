/**
 * Lesson-media data access, extracted from db.ts (Wonder audit A7, safe
 * slice). db.ts re-exports every function here, so existing imports from
 * "@/lib/db" keep working unchanged. This module must only depend on
 * getDb/types — never on db.ts internals.
 */
import crypto from "node:crypto";
import { buildPageFilterSql, getDb, getDescendantFolderIds, normalizePageValue } from "./db";
import type { LessonMedia, MediaSourceOrigin, MediaType } from "./types";

export function getMediaByFolder(
  folderId: string,
  includeDescendants = true,
  pages?: number[]
): LessonMedia[] {
  const db = getDb();
  const ids = includeDescendants ? getDescendantFolderIds(folderId) : [folderId];
  const placeholders = ids.map(() => "?").join(",");
  const pf = buildPageFilterSql(pages);
  return db
    .prepare(
      `SELECT * FROM lesson_media
       WHERE folder_id IN (${placeholders}) AND source_origin != 'lecture'${pf.clause}
       ORDER BY COALESCE(source_page, 999999) ASC, created_at DESC`
    )
    .all(...ids, ...pf.params) as unknown as LessonMedia[];
}

export function getMediaById(id: string): LessonMedia | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM lesson_media WHERE id = ?").get(id) as
    | LessonMedia
    | undefined;
  return row || null;
}

export function getMediaOwnerChildId(mediaId: string): string | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT f.child_id AS child_id
       FROM lesson_media m
       JOIN folders f ON m.folder_id = f.id
       WHERE m.id = ?`
    )
    .get(mediaId) as { child_id: string } | undefined;
  return row ? row.child_id : null;
}

export function getMediaOwnerParentId(mediaId: string): string | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT c.parent_id AS parent_id
       FROM lesson_media m
       JOIN folders f ON m.folder_id = f.id
       JOIN children c ON f.child_id = c.id
       WHERE m.id = ?`
    )
    .get(mediaId) as { parent_id?: string | null } | undefined;
  return row ? row.parent_id || "parent-owner" : null;
}

export function addLessonMedia(input: {
  id?: string;
  folder_id: string;
  title: string;
  media_type: MediaType;
  source_origin?: MediaSourceOrigin;
  mime_type?: string;
  file_path?: string;
  external_url?: string;
  script_text?: string;
  source_page?: number | null;
  file_size?: number;
}): LessonMedia {
  const db = getDb();
  const id = input.id?.trim() || `med-${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const sourceOrigin: MediaSourceOrigin = input.source_origin || "upload";

  db.prepare(
    `INSERT INTO lesson_media (
       id, folder_id, title, media_type, source_origin, mime_type,
       file_path, external_url, script_text, source_page, file_size, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.folder_id,
    input.title.trim() || "شرح الدرس",
    input.media_type,
    sourceOrigin,
    (input.mime_type || "").trim(),
    (input.file_path || "").trim(),
    (input.external_url || "").trim(),
    (input.script_text || "").trim(),
    normalizePageValue(input.source_page),
    Math.max(0, Math.round(Number(input.file_size || 0))),
    now
  );

  return getMediaById(id)!;
}

export function deleteLessonMedia(id: string): { ok: boolean; filePath?: string } {
  const db = getDb();
  const existing = getMediaById(id);
  if (!existing) return { ok: false };
  db.prepare("DELETE FROM lesson_media WHERE id = ?").run(id);
  return { ok: true, filePath: existing.file_path || undefined };
}

export function getMediaFilesForChild(childId: string): string[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT m.file_path AS file_path FROM lesson_media m
       JOIN folders f ON m.folder_id = f.id
       WHERE f.child_id = ? AND m.file_path != ''`
    )
    .all(childId) as Array<{ file_path: string }>;
  return rows.map((r) => r.file_path);
}

export function getMediaFilesForFolderTree(folderId: string): string[] {
  const db = getDb();
  const ids = getDescendantFolderIds(folderId);
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => "?").join(",");
  const rows = db
    .prepare(
      `SELECT file_path FROM lesson_media WHERE folder_id IN (${placeholders}) AND file_path != ''`
    )
    .all(...ids) as Array<{ file_path: string }>;
  return rows.map((r) => r.file_path);
}

export function getAllMediaRowsForParent(parentId: string): LessonMedia[] {
  const db = getDb();
  return db
    .prepare(
      `SELECT m.* FROM lesson_media m
       JOIN folders f ON m.folder_id = f.id
       JOIN children c ON f.child_id = c.id
       WHERE c.parent_id = ?`
    )
    .all(parentId) as unknown as LessonMedia[];
}

export function getParentMediaBytes(parentId: string): number {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(m.file_size), 0) AS total
       FROM lesson_media m
       JOIN folders f ON m.folder_id = f.id
       JOIN children c ON f.child_id = c.id
       WHERE c.parent_id = ?`
    )
    .get(parentId) as { total: number } | undefined;
  const hw = db
    .prepare("SELECT COALESCE(SUM(image_bytes), 0) AS total FROM homework_sessions WHERE parent_id = ?")
    .get(parentId) as { total: number } | undefined;
  const books = db
    .prepare("SELECT COALESCE(SUM(file_size), 0) AS total FROM homework_books WHERE parent_id = ?")
    .get(parentId) as { total: number } | undefined;
  return Number(row?.total || 0) + Number(hw?.total || 0) + Number(books?.total || 0);
}

