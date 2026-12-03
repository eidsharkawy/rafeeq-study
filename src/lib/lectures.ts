import crypto from "node:crypto";
import { getDb, getDescendantFolderIds } from "./db";

/**
 * Audio lectures: an uploaded recording (stored as a lesson_media row with source_origin
 * 'lecture', so it counts toward the media quota and is cleaned up with its folder) plus a
 * chunked, resumable transcription saved as a text source on the folder.
 */
export type LectureStatus = "processing" | "transcribing" | "paused" | "error" | "done";

export interface LectureSegment {
  start: number;
  text: string;
}

export interface LectureRow {
  id: string;
  media_id: string;
  folder_id: string;
  child_id: string;
  title: string;
  original_name: string;
  orig_file: string;
  duration_sec: number;
  status: LectureStatus;
  chunks_total: number;
  chunks_done: number;
  error: string;
  retry_at: number;
  source_id: string;
  favorite: number;
  /** 'parent' or the child id who uploaded the file. */
  uploaded_by: string;
  created_at: string;
  updated_at: string;
}

export interface LectureListItem extends LectureRow {
  folder_name: string;
  parent_folder_name: string | null;
  file_size: number;
}

export interface LectureBookmark {
  id: string;
  lecture_id: string;
  viewer_id: string;
  position_sec: number;
  note: string;
  created_at: string;
}

export const LECTURE_CHUNK_SEC = 600;

let schemaReady = false;

/** Idempotent schema additions (CREATE ... IF NOT EXISTS only). */
export function ensureLectureSchema() {
  if (schemaReady) return;
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS audio_lectures (
      id TEXT PRIMARY KEY,
      media_id TEXT NOT NULL REFERENCES lesson_media(id) ON DELETE CASCADE,
      folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
      child_id TEXT NOT NULL,
      title TEXT NOT NULL,
      original_name TEXT NOT NULL DEFAULT '',
      orig_file TEXT NOT NULL DEFAULT '',
      duration_sec REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'processing',
      chunks_total INTEGER NOT NULL DEFAULT 0,
      chunks_done INTEGER NOT NULL DEFAULT 0,
      error TEXT NOT NULL DEFAULT '',
      retry_at INTEGER NOT NULL DEFAULT 0,
      source_id TEXT NOT NULL DEFAULT '',
      favorite INTEGER NOT NULL DEFAULT 0,
      uploaded_by TEXT NOT NULL DEFAULT 'parent',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audio_lecture_chunks (
      lecture_id TEXT NOT NULL REFERENCES audio_lectures(id) ON DELETE CASCADE,
      idx INTEGER NOT NULL,
      start_sec REAL NOT NULL,
      segments_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      PRIMARY KEY (lecture_id, idx)
    );
    CREATE TABLE IF NOT EXISTS audio_lecture_positions (
      lecture_id TEXT NOT NULL REFERENCES audio_lectures(id) ON DELETE CASCADE,
      viewer_id TEXT NOT NULL,
      position_sec REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (lecture_id, viewer_id)
    );
    CREATE TABLE IF NOT EXISTS audio_lecture_bookmarks (
      id TEXT PRIMARY KEY,
      lecture_id TEXT NOT NULL REFERENCES audio_lectures(id) ON DELETE CASCADE,
      viewer_id TEXT NOT NULL,
      position_sec REAL NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_lectures_child ON audio_lectures(child_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_lectures_folder ON audio_lectures(folder_id);
    CREATE INDEX IF NOT EXISTS idx_lecture_bookmarks ON audio_lecture_bookmarks(lecture_id, viewer_id);
  `);
  const lectureCols = db.prepare("PRAGMA table_info(audio_lectures)").all() as Array<{ name: string }>;
  if (!lectureCols.some((c) => c.name === "uploaded_by")) {
    db.exec("ALTER TABLE audio_lectures ADD COLUMN uploaded_by TEXT NOT NULL DEFAULT 'parent'");
  }
  schemaReady = true;
}

function db() {
  ensureLectureSchema();
  return getDb();
}

const now = () => new Date().toISOString();

export function createLecture(input: {
  mediaId: string;
  folderId: string;
  childId: string;
  title: string;
  originalName: string;
  origFile: string;
  uploadedBy?: string;
}): LectureRow {
  const id = `lec-${crypto.randomUUID()}`;
  const t = now();
  const uploadedBy = (input.uploadedBy || "parent").trim() || "parent";
  db()
    .prepare(
      `INSERT INTO audio_lectures (id, media_id, folder_id, child_id, title, original_name, orig_file, status, uploaded_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'processing', ?, ?, ?)`
    )
    .run(id, input.mediaId, input.folderId, input.childId, input.title, input.originalName, input.origFile, uploadedBy, t, t);
  return getLecture(id)!;
}

export function getLecture(id: string): LectureRow | null {
  const row = db().prepare("SELECT * FROM audio_lectures WHERE id = ?").get(id) as LectureRow | undefined;
  return row || null;
}

export function updateLecture(
  id: string,
  patch: Partial<
    Pick<
      LectureRow,
      | "title"
      | "orig_file"
      | "duration_sec"
      | "status"
      | "chunks_total"
      | "chunks_done"
      | "error"
      | "retry_at"
      | "source_id"
      | "favorite"
    >
  >
) {
  const keys = Object.keys(patch) as Array<keyof typeof patch>;
  if (keys.length === 0) return;
  const sets = keys.map((k) => `${k} = ?`).join(", ");
  const values = keys.map((k) => patch[k] as string | number);
  db()
    .prepare(`UPDATE audio_lectures SET ${sets}, updated_at = ? WHERE id = ?`)
    .run(...values, now(), id);
}

const LIST_SQL = `
  SELECT l.*, f.name AS folder_name, pf.name AS parent_folder_name, m.file_size AS file_size
  FROM audio_lectures l
  JOIN folders f ON l.folder_id = f.id
  LEFT JOIN folders pf ON f.parent_id = pf.id
  JOIN lesson_media m ON l.media_id = m.id`;

export function listLecturesForChild(childId: string): LectureListItem[] {
  return db()
    .prepare(`${LIST_SQL} WHERE l.child_id = ? ORDER BY l.created_at DESC`)
    .all(childId) as unknown as LectureListItem[];
}

export function listLecturesForFolderTree(folderId: string): LectureListItem[] {
  const ids = getDescendantFolderIds(folderId);
  if (ids.length === 0) return [];
  const ph = ids.map(() => "?").join(",");
  return db()
    .prepare(`${LIST_SQL} WHERE l.folder_id IN (${ph}) ORDER BY l.created_at DESC`)
    .all(...ids) as unknown as LectureListItem[];
}

export function countLecturesForChild(childId: string): number {
  const row = db().prepare("SELECT COUNT(*) AS n FROM audio_lectures WHERE child_id = ?").get(childId) as
    | { n: number }
    | undefined;
  return Number(row?.n || 0);
}

/** Lectures left mid-job (server restart): reported as paused so they can be resumed. */
export function listUnfinishedLectureIds(): string[] {
  const rows = db()
    .prepare("SELECT id FROM audio_lectures WHERE status IN ('processing','transcribing')")
    .all() as Array<{ id: string }>;
  return rows.map((r) => r.id);
}

export function getDoneChunkIndexes(lectureId: string): Set<number> {
  const rows = db().prepare("SELECT idx FROM audio_lecture_chunks WHERE lecture_id = ?").all(lectureId) as Array<{
    idx: number;
  }>;
  return new Set(rows.map((r) => r.idx));
}

export function saveChunk(lectureId: string, idx: number, startSec: number, segments: LectureSegment[]) {
  db()
    .prepare(
      `INSERT INTO audio_lecture_chunks (lecture_id, idx, start_sec, segments_json, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(lecture_id, idx) DO UPDATE SET start_sec = excluded.start_sec, segments_json = excluded.segments_json`
    )
    .run(lectureId, idx, startSec, JSON.stringify(segments), now());
}

export function clearChunks(lectureId: string) {
  db().prepare("DELETE FROM audio_lecture_chunks WHERE lecture_id = ?").run(lectureId);
}

export function getLectureSegments(lectureId: string): LectureSegment[] {
  const rows = db()
    .prepare("SELECT segments_json FROM audio_lecture_chunks WHERE lecture_id = ? ORDER BY idx ASC")
    .all(lectureId) as Array<{ segments_json: string }>;
  const out: LectureSegment[] = [];
  for (const r of rows) {
    try {
      const segs = JSON.parse(r.segments_json) as LectureSegment[];
      for (const s of segs) {
        if (s && typeof s.text === "string" && s.text.trim()) out.push({ start: Number(s.start) || 0, text: s.text });
      }
    } catch {
      // skip corrupt chunk
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function transcriptToText(segments: LectureSegment[]): string {
  return segments.map((s) => `[${formatClock(s.start)}] ${s.text.trim()}`).join("\n\n");
}

/** Insert or refresh the folder source that holds the transcript (source_type 'text'). */
export function upsertTranscriptSource(lecture: LectureRow, text: string): string {
  const d = db();
  const name = `تفريغ محاضرة صوتية: ${lecture.title}`.slice(0, 250);
  if (lecture.source_id) {
    const res = d
      .prepare("UPDATE lesson_sources SET summary_text = ?, source_name = ? WHERE id = ?")
      .run(text, name, lecture.source_id);
    if (Number(res.changes) > 0) return lecture.source_id;
  }
  const id = `src-${crypto.randomUUID().slice(0, 10)}`;
  d.prepare(
    `INSERT INTO lesson_sources (id, folder_id, source_name, source_type, summary_text, created_at)
     VALUES (?, ?, ?, 'text', ?, ?)`
  ).run(id, lecture.folder_id, name, text, now());
  return id;
}

/** Deletes the lecture rows, its media row and transcript source. Returns files to remove. */
export function deleteLecture(id: string): string[] {
  const lecture = getLecture(id);
  if (!lecture) return [];
  const d = db();
  const media = d.prepare("SELECT file_path FROM lesson_media WHERE id = ?").get(lecture.media_id) as
    | { file_path: string }
    | undefined;
  d.prepare("DELETE FROM audio_lectures WHERE id = ?").run(id);
  d.prepare("DELETE FROM lesson_media WHERE id = ?").run(lecture.media_id);
  if (lecture.source_id) d.prepare("DELETE FROM lesson_sources WHERE id = ?").run(lecture.source_id);
  return [media?.file_path || "", lecture.orig_file].filter(Boolean);
}

export function getPosition(lectureId: string, viewerId: string): number {
  const row = db()
    .prepare("SELECT position_sec FROM audio_lecture_positions WHERE lecture_id = ? AND viewer_id = ?")
    .get(lectureId, viewerId) as { position_sec: number } | undefined;
  return Number(row?.position_sec || 0);
}

export function getPositionsForViewer(viewerId: string): Record<string, number> {
  const rows = db()
    .prepare("SELECT lecture_id, position_sec FROM audio_lecture_positions WHERE viewer_id = ?")
    .all(viewerId) as Array<{ lecture_id: string; position_sec: number }>;
  return Object.fromEntries(rows.map((r) => [r.lecture_id, Number(r.position_sec)]));
}

export function savePosition(lectureId: string, viewerId: string, position: number) {
  db()
    .prepare(
      `INSERT INTO audio_lecture_positions (lecture_id, viewer_id, position_sec, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(lecture_id, viewer_id) DO UPDATE SET position_sec = excluded.position_sec, updated_at = excluded.updated_at`
    )
    .run(lectureId, viewerId, position, now());
}

export function listBookmarks(lectureId: string, viewerId: string): LectureBookmark[] {
  return db()
    .prepare(
      "SELECT * FROM audio_lecture_bookmarks WHERE lecture_id = ? AND viewer_id = ? ORDER BY position_sec ASC"
    )
    .all(lectureId, viewerId) as unknown as LectureBookmark[];
}

export function addBookmark(lectureId: string, viewerId: string, position: number, note: string): LectureBookmark {
  const id = `bm-${crypto.randomUUID().slice(0, 12)}`;
  db()
    .prepare(
      "INSERT INTO audio_lecture_bookmarks (id, lecture_id, viewer_id, position_sec, note, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    )
    .run(id, lectureId, viewerId, position, note, now());
  return db().prepare("SELECT * FROM audio_lecture_bookmarks WHERE id = ?").get(id) as unknown as LectureBookmark;
}

export function deleteBookmark(lectureId: string, viewerId: string, bookmarkId: string): boolean {
  const res = db()
    .prepare("DELETE FROM audio_lecture_bookmarks WHERE id = ? AND lecture_id = ? AND viewer_id = ?")
    .run(bookmarkId, lectureId, viewerId);
  return Number(res.changes) > 0;
}

export function countBookmarksForViewer(viewerId: string): Record<string, number> {
  const rows = db()
    .prepare("SELECT lecture_id, COUNT(*) AS n FROM audio_lecture_bookmarks WHERE viewer_id = ? GROUP BY lecture_id")
    .all(viewerId) as Array<{ lecture_id: string; n: number }>;
  return Object.fromEntries(rows.map((r) => [r.lecture_id, Number(r.n)]));
}

/** Update the media row after transcoding (new compact file + real size). */
export function updateLectureMediaFile(mediaId: string, fileName: string, mime: string, size: number) {
  db()
    .prepare("UPDATE lesson_media SET file_path = ?, mime_type = ?, file_size = ? WHERE id = ?")
    .run(fileName, mime, size, mediaId);
}
