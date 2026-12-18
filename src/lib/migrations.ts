/**
 * Numbered schema migrations (Wonder audit A5).
 *
 * Before this module, schema evolution lived in db.ts createSchema plus
 * dozens of lazy ensure*Schema() helpers, so there was no record of which
 * schema version a database was on. From now on:
 *
 *  - Every NEW schema change is a numbered migration appended to MIGRATIONS.
 *  - runMigrations() executes each unapplied migration exactly once, in
 *    order, inside a transaction, and records it in schema_migrations
 *    (mirrored to PRAGMA user_version).
 *  - The pre-existing createSchema/ensure* DDL stays as the idempotent
 *    baseline (migration 1 is a marker for it); migrations must themselves
 *    be defensive (IF NOT EXISTS / column checks) so a database that
 *    partially applied a change by the old path still converges.
 *
 * This module takes the DatabaseSync handle as a parameter and never
 * imports db.ts (no import cycle with getDb).
 */
import type { DatabaseSync } from "node:sqlite";

export interface Migration {
  version: number;
  name: string;
  up: (db: DatabaseSync) => void;
}

function hasColumn(db: DatabaseSync, table: string, column: string): boolean {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return cols.some((c) => c.name === column);
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: "baseline-createSchema-and-ensure-helpers",
    // Marker only: the baseline schema is created by db.ts createSchema and
    // the lazy ensure*Schema helpers, all idempotent. Recording the version
    // is the change.
    up: () => {},
  },
  {
    version: 2,
    name: "mock-exams-submission-key",
    // B6: client-generated UUID per mock-exam submission attempt, stored so
    // a retried/replayed submit is recognised as the same attempt.
    up: (db) => {
      // mock_exams is created lazily by learning's ensure*Schema, so on a
      // brand-new database the table may not exist yet at migration time;
      // the column is (re)checked by ensureMockExamSubmissionKey on the
      // learning path in that case.
      const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='mock_exams'").get();
      if (table && !hasColumn(db, "mock_exams", "submission_key")) {
        db.exec("ALTER TABLE mock_exams ADD COLUMN submission_key TEXT NOT NULL DEFAULT ''");
      }
    },
  },
  {
    version: 3,
    name: "submission-keys-table",
    // B6: generic idempotency ledger for finish-style endpoints. The first
    // execution stores its JSON result; a replay with the same key returns
    // the stored result instead of awarding XP/stars a second time.
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS submission_keys (
          child_id TEXT NOT NULL,
          kind TEXT NOT NULL,
          submission_key TEXT NOT NULL,
          result_json TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL,
          PRIMARY KEY (child_id, kind, submission_key)
        );
      `);
    },
  },
];

export function appliedMigrationVersions(db: DatabaseSync): number[] {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);
  const rows = db.prepare("SELECT version FROM schema_migrations ORDER BY version").all() as Array<{ version: number }>;
  return rows.map((r) => Number(r.version));
}

/** Run every unapplied migration once, in version order. Returns the versions applied by this call. */
export function runMigrations(db: DatabaseSync): number[] {
  const applied = new Set(appliedMigrationVersions(db));
  const doneNow: number[] = [];
  for (const m of [...MIGRATIONS].sort((a, b) => a.version - b.version)) {
    if (applied.has(m.version)) continue;
    db.exec("BEGIN IMMEDIATE");
    try {
      m.up(db);
      db.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)").run(
        m.version,
        m.name,
        new Date().toISOString()
      );
      db.exec(`PRAGMA user_version = ${m.version}`);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    doneNow.push(m.version);
  }
  return doneNow;
}

export function currentSchemaVersion(db: DatabaseSync): number {
  const versions = appliedMigrationVersions(db);
  return versions.length ? Math.max(...versions) : 0;
}
