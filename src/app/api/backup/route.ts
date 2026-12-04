import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import { getAllChildren, getDb } from "@/lib/db";

export async function GET() {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;

  const db = getDb();
  const children = getAllChildren(parent.id);
  const kidIds = children.map((c) => c.id);
  // Folder owners = the children plus the shared grade libraries they read from.
  const childIds = Array.from(new Set([...kidIds, ...children.map((c) => c.library_id || "").filter(Boolean)]));
  const placeholders = childIds.map(() => "?").join(",");
  const kidPh = kidIds.map(() => "?").join(",");

  const folders = childIds.length
    ? db
        .prepare(`SELECT * FROM folders WHERE child_id IN (${placeholders}) ORDER BY sort_order ASC`)
        .all(...childIds)
    : [];
  const vocab_words = childIds.length
    ? db
        .prepare(
          `SELECT w.* FROM vocab_words w
           JOIN folders f ON w.folder_id = f.id
           WHERE f.child_id IN (${placeholders})`
        )
        .all(...childIds)
    : [];
  const study_cards = childIds.length
    ? db
        .prepare(
          `SELECT s.* FROM study_cards s
           JOIN folders f ON s.folder_id = f.id
           WHERE f.child_id IN (${placeholders})`
        )
        .all(...childIds)
    : [];
  const questions = childIds.length
    ? db
        .prepare(
          `SELECT q.* FROM questions q
           JOIN folders f ON q.folder_id = f.id
           WHERE f.child_id IN (${placeholders})`
        )
        .all(...childIds)
    : [];
  const lesson_sources = childIds.length
    ? db
        .prepare(
          `SELECT ls.* FROM lesson_sources ls
           JOIN folders f ON ls.folder_id = f.id
           WHERE f.child_id IN (${placeholders})`
        )
        .all(...childIds)
    : [];
  const lesson_media = childIds.length
    ? db
        .prepare(
          `SELECT m.id, m.folder_id, m.title, m.media_type, m.source_origin, m.mime_type,
                  m.external_url, m.script_text, m.source_page, m.file_size, m.created_at
           FROM lesson_media m
           JOIN folders f ON m.folder_id = f.id
           WHERE f.child_id IN (${placeholders})`
        )
        .all(...childIds)
    : [];
  const practice_sessions = childIds.length
    ? db
        .prepare(
          `SELECT * FROM practice_sessions WHERE child_id IN (${kidPh}) ORDER BY created_at DESC`
        )
        .all(...kidIds)
    : [];
  const word_progress = kidIds.length
    ? db.prepare(`SELECT * FROM word_progress WHERE child_id IN (${kidPh})`).all(...kidIds)
    : [];
  const card_progress = kidIds.length
    ? db.prepare(`SELECT * FROM card_progress WHERE child_id IN (${kidPh})`).all(...kidIds)
    : [];

  const payload = {
    exportedAt: new Date().toISOString(),
    app: "Rafeeq Study",
    parent: { id: parent.id, email: parent.email, name: parent.name },
    children,
    folders,
    vocab_words,
    study_cards,
    questions,
    lesson_sources,
    lesson_media,
    lesson_media_note: "Audio/video files are stored on the server and are not embedded in this backup.",
    practice_sessions,
    word_progress,
    card_progress,
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="rafeeq-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
