import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import { getAllChildren, getDb } from "@/lib/db";

export async function GET() {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;

  const db = getDb();
  const children = getAllChildren(parent.id);
  const childIds = children.map((c) => c.id);
  const placeholders = childIds.map(() => "?").join(",");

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
  const practice_sessions = childIds.length
    ? db
        .prepare(
          `SELECT * FROM practice_sessions WHERE child_id IN (${placeholders}) ORDER BY created_at DESC`
        )
        .all(...childIds)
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
    practice_sessions,
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="rafeeq-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
