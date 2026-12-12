import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-delete-account-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import { deleteParentAccount } from "../account-deletion";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

const db = getDb();
const now = new Date().toISOString();

// Two families; deleting one must not touch the other or the shared library.
for (const [pid, email] of [["p-del", "del@test"], ["p-keep", "keep@test"]] as const) {
  db.prepare(
    "INSERT OR IGNORE INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES (?, ?, 'ولي أمر', 'parent', 'active', ?, ?)"
  ).run(pid, email, now, now);
}
db.prepare(
  "INSERT OR IGNORE INTO children (id, parent_id, name, grade_level, created_at) VALUES ('kid-del', 'p-del', 'طفل الحذف', 'الصف الرابع الابتدائي', ?)"
).run(now);
db.prepare(
  "INSERT OR IGNORE INTO children (id, parent_id, name, grade_level, created_at) VALUES ('kid-keep', 'p-keep', 'طفل البقاء', 'الصف الرابع الابتدائي', ?)"
).run(now);
db.prepare(
  "INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES ('fold-del', NULL, 'kid-del', 'رياضيات', 'subject', 'math', ?)"
).run(now);
db.prepare(
  "INSERT OR IGNORE INTO vocab_words (id, folder_id, word, meaning_ar, created_at) VALUES ('w-del', 'fold-del', 'think', 'يفكر', ?)"
).run(now);
// A feature table that only exists lazily in production code paths.
db.exec(
  "CREATE TABLE IF NOT EXISTS push_subscriptions (endpoint TEXT PRIMARY KEY, parent_id TEXT NOT NULL DEFAULT '', child_id TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'child', p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at TEXT NOT NULL, last_sent_at TEXT)"
);
db.prepare(
  "INSERT INTO push_subscriptions (endpoint, parent_id, child_id, p256dh, auth, created_at) VALUES ('https://push.example/del', 'p-del', 'kid-del', 'k', 'a', ?)"
).run(now);
db.prepare(
  "INSERT INTO push_subscriptions (endpoint, parent_id, child_id, p256dh, auth, created_at) VALUES ('https://push.example/keep', 'p-keep', 'kid-keep', 'k', 'a', ?)"
).run(now);

function count(sql: string, ...params: string[]): number {
  return (db.prepare(sql).get(...params) as { n: number }).n;
}

describe("deleteParentAccount", () => {
  it("rejects an unknown parent", () => {
    expect(deleteParentAccount("nope").ok).toBe(false);
  });

  it("deletes parent, children and their rows, keeps other families", () => {
    const res = deleteParentAccount("p-del");
    expect(res.ok).toBe(true);
    expect(res.deletedChildren).toBe(1);
    expect(count("SELECT COUNT(*) n FROM parents WHERE id='p-del'")).toBe(0);
    expect(count("SELECT COUNT(*) n FROM children WHERE id='kid-del'")).toBe(0);
    expect(count("SELECT COUNT(*) n FROM folders WHERE id='fold-del'")).toBe(0);
    expect(count("SELECT COUNT(*) n FROM vocab_words WHERE id='w-del'")).toBe(0);
    expect(count("SELECT COUNT(*) n FROM push_subscriptions WHERE parent_id='p-del'")).toBe(0);
    expect(count("SELECT COUNT(*) n FROM parents WHERE id='p-keep'")).toBe(1);
    expect(count("SELECT COUNT(*) n FROM children WHERE id='kid-keep'")).toBe(1);
    expect(count("SELECT COUNT(*) n FROM push_subscriptions WHERE parent_id='p-keep'")).toBe(1);
  });
});
