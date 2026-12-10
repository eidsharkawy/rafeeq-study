import { getDb, getMediaFilesForChild } from "./db";

/**
 * Full account deletion for Google Play's account-deletion requirement.
 *
 * Deletes the parent row, every child profile under it, and every row in
 * every feature table that references those children or the parent. The
 * sweep is dynamic (sqlite_master + PRAGMA table_info) so new feature
 * tables with a child_id/parent_id column are covered automatically
 * instead of leaving orphaned child data behind.
 *
 * Shared grade-library content is NOT the family's private data: library
 * folders carry the library id (not a child id) so the sweep never touches
 * them, and shared library books are kept with the uploader reference
 * blanked out so classmates keep their book.
 */

const CHILD_COLUMNS = [
  "child_id",
  "host_child_id",
  "guest_child_id",
  "child_a",
  "child_b",
  "student_id",
] as const;

const PARENT_COLUMNS = ["parent_id", "uploaded_by", "created_by"] as const;

/** Tables never swept row-by-row: handled explicitly or instance-wide. */
const SKIP_TABLES = new Set(["parents", "children", "app_settings"]);

export interface AccountDeletionResult {
  ok: boolean;
  error?: string;
  mediaFiles: string[];
  deletedChildren: number;
  deletedRows: number;
}

function tableExists(db: ReturnType<typeof getDb>, name: string): boolean {
  return Boolean(
    db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?")
      .get(name)
  );
}

export function deleteParentAccount(parentId: string): AccountDeletionResult {
  const db = getDb();
  const parent = db
    .prepare("SELECT id FROM parents WHERE id = ?")
    .get(parentId) as { id: string } | undefined;
  if (!parent) {
    return { ok: false, error: "حساب ولي الأمر غير موجود", mediaFiles: [], deletedChildren: 0, deletedRows: 0 };
  }

  const childIds = (
    db.prepare("SELECT id FROM children WHERE parent_id = ?").all(parentId) as Array<{
      id: string;
    }>
  ).map((r) => r.id);

  // Collect uploaded files before rows disappear.
  const mediaFiles: string[] = [];
  for (const childId of childIds) mediaFiles.push(...getMediaFilesForChild(childId));
  if (childIds.length && tableExists(db, "homework_sessions")) {
    const marks = childIds.map(() => "?").join(",");
    const rows = db
      .prepare(`SELECT images_json FROM homework_sessions WHERE child_id IN (${marks})`)
      .all(...childIds) as Array<{ images_json: string }>;
    for (const r of rows) {
      try {
        for (const img of JSON.parse(r.images_json || "[]") as Array<{ file?: string }>) {
          if (img.file) mediaFiles.push(img.file);
        }
      } catch {
        // corrupt row: nothing to unlink
      }
    }
  }
  if (tableExists(db, "homework_books")) {
    const rows = db
      .prepare(
        "SELECT file_path FROM homework_books WHERE parent_id = ? AND (library_id IS NULL OR library_id = '') AND file_path != ''"
      )
      .all(parentId) as Array<{ file_path: string }>;
    mediaFiles.push(...rows.map((r) => r.file_path));
  }
  if (childIds.length && tableExists(db, "reports")) {
    const marks = childIds.map(() => "?").join(",");
    const rows = db
      .prepare(
        `SELECT audio_path FROM reports WHERE child_id IN (${marks}) AND audio_path != ''`
      )
      .all(...childIds) as Array<{ audio_path: string }>;
    mediaFiles.push(...rows.map((r) => r.audio_path));
  }

  let deletedRows = 0;
  db.exec("BEGIN TRANSACTION");
  try {
    // Shared library books stay for classmates; drop the uploader link.
    if (tableExists(db, "homework_books")) {
      db.prepare(
        "UPDATE homework_books SET parent_id = '', child_id = '' WHERE parent_id = ? AND library_id IS NOT NULL AND library_id != ''"
      ).run(parentId);
    }

    const tables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
      )
      .all() as Array<{ name: string }>;

    for (const { name } of tables) {
      if (SKIP_TABLES.has(name)) continue;
      const cols = (
        db.prepare(`PRAGMA table_info(${JSON.stringify(name)})`).all() as Array<{
          name: string;
        }>
      ).map((c) => c.name);

      const conditions: string[] = [];
      const params: string[] = [];
      if (childIds.length) {
        const marks = childIds.map(() => "?").join(",");
        for (const col of CHILD_COLUMNS) {
          if (cols.includes(col)) {
            conditions.push(`"${col}" IN (${marks})`);
            params.push(...childIds);
          }
        }
      }
      for (const col of PARENT_COLUMNS) {
        if (cols.includes(col)) {
          conditions.push(`"${col}" = ?`);
          params.push(parentId);
        }
      }
      if (!conditions.length) continue;
      const res = db
        .prepare(`DELETE FROM "${name}" WHERE ${conditions.join(" OR ")}`)
        .run(...params);
      deletedRows += Number(res.changes || 0);
    }

    const childRes = db.prepare("DELETE FROM children WHERE parent_id = ?").run(parentId);
    deletedRows += Number(childRes.changes || 0);
    const parentRes = db.prepare("DELETE FROM parents WHERE id = ?").run(parentId);
    deletedRows += Number(parentRes.changes || 0);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return { ok: true, mediaFiles, deletedChildren: childIds.length, deletedRows };
}
