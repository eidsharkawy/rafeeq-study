import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { appliedMigrationVersions, currentSchemaVersion, MIGRATIONS, runMigrations } from "../migrations";

function freshDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  // Minimal stand-in for the pre-migration schema the migrations touch.
  db.exec("CREATE TABLE mock_exams (id TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'active')");
  return db;
}

describe("numbered migrations (A5)", () => {
  it("applies every migration once, in order, and records them", () => {
    const db = freshDb();
    const applied = runMigrations(db);
    expect(applied).toEqual(MIGRATIONS.map((m) => m.version));
    expect(currentSchemaVersion(db)).toBe(Math.max(...MIGRATIONS.map((m) => m.version)));
    expect(appliedMigrationVersions(db)).toEqual(MIGRATIONS.map((m) => m.version));
    const uv = db.prepare("PRAGMA user_version").get() as { user_version: number };
    expect(uv.user_version).toBe(currentSchemaVersion(db));
  });

  it("is a no-op on the second run", () => {
    const db = freshDb();
    runMigrations(db);
    expect(runMigrations(db)).toEqual([]);
  });

  it("adds the submission_key column and the submission_keys table", () => {
    const db = freshDb();
    runMigrations(db);
    const cols = (db.prepare("PRAGMA table_info(mock_exams)").all() as Array<{ name: string }>).map((c) => c.name);
    expect(cols).toContain("submission_key");
    const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='submission_keys'").get();
    expect(table).toBeTruthy();
  });

  it("converges when the column already exists (old lazy path got there first)", () => {
    const db = freshDb();
    db.exec("ALTER TABLE mock_exams ADD COLUMN submission_key TEXT NOT NULL DEFAULT ''");
    expect(() => runMigrations(db)).not.toThrow();
    expect(runMigrations(db)).toEqual([]);
  });
});
