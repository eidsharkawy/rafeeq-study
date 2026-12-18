import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { dayKey, endOfTodayIso } from "./dates";
import { DAY_MS, scheduleWord } from "./spaced-repetition";
import {
  canonicalGradeValue,
  FOUNDATION_LIBRARY_ID,
  gradeLibraryId,
  isFoundationLibraryId,
  isLibraryOwnerId,
  isUniversityGrade,
} from "./grades";
import { ensureFoundationSeed } from "./foundation-seed";
import { runMigrations } from "./migrations";
import { createTtlCache, type TtlCache } from "./perf-core";
import { CONTENT_REPORTS_DDL } from "./content-reports-core";
import { LESSON_SUMMARIES_DDL, type LessonSummaryContent } from "./lesson-summary-core";
import {
  ageYearsFromBirthDate,
  normalizeAppearance,
  normalizeBirthDate,
  parseAppearanceJson,
  parseChildGender,
  type ChildAppearance,
  type ChildGender,
} from "./child-profile-core";
import {
  isTermArchived,
  normalizeTerm,
  normalizeTermState,
  type ChildTermState,
  type Term,
} from "./term-core";
import type {
  ChildProfile,
  Folder,
  FolderKind,
  FolderPageSummary,
  FolderWithStats,
  LessonMedia,
  LessonSource,
  MediaSourceOrigin,
  MediaType,
  ParentAccount,
  ParentRole,
  ParentStatus,
  PracticeSession,
  QuestionType,
  QuizQuestion,
  SourceType,
  StudyCard,
  SubjectType,
  VocabWord,
} from "./types";

declare global {
  var __rafeeqDb: DatabaseSync | undefined;
  var __rafeeqFoldersCache: TtlCache<Folder[]> | undefined;
  var __rafeeqSearchFtsReady: boolean | undefined;
}

/**
 * Folder tree cache: the tree (subjects/units/foundation) is read on almost
 * every page but changes rarely. Every write path that touches folders must
 * call invalidateFoldersCache() — the 30s TTL is only a safety net.
 * Progress stats are NOT cached, so mastery numbers are always live.
 */
export function foldersCache(): TtlCache<Folder[]> {
  if (!globalThis.__rafeeqFoldersCache) {
    globalThis.__rafeeqFoldersCache = createTtlCache<Folder[]>(30_000);
  }
  return globalThis.__rafeeqFoldersCache;
}
export type { ChildTermState, Term };

export function invalidateFoldersCache() {
  foldersCache().invalidate();
}

/**
 * FTS5 trigram index for substring search in words/cards (Arabic + English).
 * Additive virtual tables + sync triggers; if FTS5 is unavailable the search
 * silently falls back to the previous LIKE scan. Existing data is untouched.
 */
function ensureSearchIndex(db: DatabaseSync) {
  if (globalThis.__rafeeqSearchFtsReady !== undefined) return;
  try {
    db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS search_words_fts USING fts5(word, meaning_ar, phonetic_ar, tokenize='trigram');
      CREATE VIRTUAL TABLE IF NOT EXISTS search_cards_fts USING fts5(front, back, tokenize='trigram');
    `);
    const wordCount = (db.prepare("SELECT COUNT(*) AS n FROM search_words_fts").get() as { n: number }).n;
    if (wordCount === 0) {
      db.exec("INSERT INTO search_words_fts(rowid, word, meaning_ar, phonetic_ar) SELECT rowid, word, meaning_ar, phonetic_ar FROM vocab_words");
    }
    const cardCount = (db.prepare("SELECT COUNT(*) AS n FROM search_cards_fts").get() as { n: number }).n;
    if (cardCount === 0) {
      db.exec("INSERT INTO search_cards_fts(rowid, front, back) SELECT rowid, front, back FROM study_cards");
    }
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS trg_words_fts_ins AFTER INSERT ON vocab_words BEGIN
        INSERT INTO search_words_fts(rowid, word, meaning_ar, phonetic_ar) VALUES (new.rowid, new.word, new.meaning_ar, new.phonetic_ar);
      END;
      CREATE TRIGGER IF NOT EXISTS trg_words_fts_upd AFTER UPDATE ON vocab_words BEGIN
        DELETE FROM search_words_fts WHERE rowid = old.rowid;
        INSERT INTO search_words_fts(rowid, word, meaning_ar, phonetic_ar) VALUES (new.rowid, new.word, new.meaning_ar, new.phonetic_ar);
      END;
      CREATE TRIGGER IF NOT EXISTS trg_words_fts_del AFTER DELETE ON vocab_words BEGIN
        DELETE FROM search_words_fts WHERE rowid = old.rowid;
      END;
      CREATE TRIGGER IF NOT EXISTS trg_cards_fts_ins AFTER INSERT ON study_cards BEGIN
        INSERT INTO search_cards_fts(rowid, front, back) VALUES (new.rowid, new.front, new.back);
      END;
      CREATE TRIGGER IF NOT EXISTS trg_cards_fts_upd AFTER UPDATE ON study_cards BEGIN
        DELETE FROM search_cards_fts WHERE rowid = old.rowid;
        INSERT INTO search_cards_fts(rowid, front, back) VALUES (new.rowid, new.front, new.back);
      END;
      CREATE TRIGGER IF NOT EXISTS trg_cards_fts_del AFTER DELETE ON study_cards BEGIN
        DELETE FROM search_cards_fts WHERE rowid = old.rowid;
      END;
      CREATE INDEX IF NOT EXISTS idx_folders_child_parent ON folders(child_id, parent_id);
      CREATE INDEX IF NOT EXISTS idx_vocab_lower_word ON vocab_words(lower(word));
      CREATE INDEX IF NOT EXISTS idx_questions_difficulty ON questions(difficulty DESC);
      CREATE INDEX IF NOT EXISTS idx_sessions_child_created ON practice_sessions(child_id, created_at);
    `);
    globalThis.__rafeeqSearchFtsReady = true;
  } catch {
    globalThis.__rafeeqSearchFtsReady = false;
  }
}

function getDatabasePath(): string {
  return process.env.DATABASE_PATH || path.join(process.cwd(), "data", "rafeeq.db");
}

function hashPinWithSalt(pin: string, salt: string): string {
  return crypto.scryptSync(pin, salt, 32).toString("hex");
}

function createSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS parents (
      id TEXT PRIMARY KEY,
      google_sub TEXT UNIQUE,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'parent' CHECK(role IN ('owner','parent','teacher')),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled','pending')),
      created_at TEXT NOT NULL,
      last_login_at TEXT NOT NULL,
      session_version INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS word_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      child_id TEXT NOT NULL,
      word_id TEXT NOT NULL,
      correct INTEGER NOT NULL,
      mode TEXT NOT NULL DEFAULT '',
      mastery_before INTEGER NOT NULL DEFAULT 0,
      mastery_after INTEGER NOT NULL DEFAULT 0,
      day TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_attempts_child_day ON word_attempts(child_id, day);
    CREATE INDEX IF NOT EXISTS idx_attempts_word ON word_attempts(word_id);

    CREATE TABLE IF NOT EXISTS xp_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      child_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      xp INTEGER NOT NULL,
      ref TEXT NOT NULL DEFAULT '',
      day TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_xp_child_day ON xp_events(child_id, day);
    CREATE INDEX IF NOT EXISTS idx_xp_child_kind_ref_day ON xp_events(child_id, kind, ref, day);

    CREATE TABLE IF NOT EXISTS child_rewards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      child_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      code TEXT NOT NULL,
      day TEXT NOT NULL DEFAULT '',
      earned_at TEXT NOT NULL,
      seen INTEGER NOT NULL DEFAULT 0,
      UNIQUE(child_id, kind, code, day)
    );

    CREATE TABLE IF NOT EXISTS ai_usage (
      parent_id TEXT NOT NULL,
      day TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (parent_id, day)
    );

    CREATE TABLE IF NOT EXISTS children (
      id TEXT PRIMARY KEY,
      parent_id TEXT NOT NULL DEFAULT 'parent-owner',
      name TEXT NOT NULL,
      grade_level TEXT NOT NULL DEFAULT '',
      avatar TEXT NOT NULL DEFAULT '🦁',
      color TEXT NOT NULL DEFAULT '#C44A20',
      sort_order INTEGER NOT NULL DEFAULT 0,
      username TEXT,
      password_salt TEXT,
      password_hash TEXT,
      gender TEXT CHECK(gender IS NULL OR gender IN ('boy','girl')),
      birth_date TEXT,
      appearance_json TEXT NOT NULL DEFAULT '{}',
      current_term INTEGER NOT NULL DEFAULT 1 CHECK(current_term IN (1,2)),
      show_first_term INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS folders (
      id TEXT PRIMARY KEY,
      parent_id TEXT REFERENCES folders(id) ON DELETE CASCADE,
      child_id TEXT NOT NULL DEFAULT 'child-default',
      name TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('grade','subject','unit')),
      subject_type TEXT NOT NULL DEFAULT 'english' CHECK(subject_type IN ('english','arabic','science','social','math','other')),
      grade_level TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#2457A7',
      icon TEXT NOT NULL DEFAULT 'book',
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      cover_book_id TEXT NOT NULL DEFAULT '',
      term TEXT NOT NULL DEFAULT 'first' CHECK(term IN ('first','second','general'))
    );

    CREATE TABLE IF NOT EXISTS vocab_words (
      id TEXT PRIMARY KEY,
      folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
      word TEXT NOT NULL,
      meaning_ar TEXT NOT NULL,
      phonetic_ar TEXT NOT NULL DEFAULT '',
      syllables TEXT NOT NULL DEFAULT '',
      part_of_speech TEXT NOT NULL DEFAULT '',
      example_en TEXT NOT NULL DEFAULT '',
      example_ar TEXT NOT NULL DEFAULT '',
      emoji TEXT NOT NULL DEFAULT '📝',
      difficulty INTEGER NOT NULL DEFAULT 1,
      mastery_level INTEGER NOT NULL DEFAULT 0,
      correct_count INTEGER NOT NULL DEFAULT 0,
      wrong_count INTEGER NOT NULL DEFAULT 0,
      next_review_at TEXT,
      source_page INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS study_cards (
      id TEXT PRIMARY KEY,
      folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
      front TEXT NOT NULL,
      back TEXT NOT NULL,
      hint TEXT NOT NULL DEFAULT '',
      mastery_level INTEGER NOT NULL DEFAULT 0,
      source_page INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
      question_type TEXT NOT NULL CHECK(question_type IN ('mcq','true_false','fill_blank')),
      prompt TEXT NOT NULL,
      options_json TEXT NOT NULL DEFAULT '[]',
      correct_answer TEXT NOT NULL,
      explanation_ar TEXT NOT NULL DEFAULT '',
      difficulty INTEGER NOT NULL DEFAULT 1,
      source_page INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lesson_sources (
      id TEXT PRIMARY KEY,
      folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
      source_name TEXT NOT NULL,
      source_type TEXT NOT NULL CHECK(source_type IN ('pdf','image','text')),
      summary_text TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS practice_sessions (
      id TEXT PRIMARY KEY,
      folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
      child_id TEXT NOT NULL DEFAULT 'child-default',
      mode TEXT NOT NULL,
      score INTEGER NOT NULL DEFAULT 0,
      total INTEGER NOT NULL DEFAULT 0,
      stars_earned INTEGER NOT NULL DEFAULT 0,
      duration_sec INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lesson_media (
      id TEXT PRIMARY KEY,
      folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      media_type TEXT NOT NULL CHECK(media_type IN ('audio','video')),
      source_origin TEXT NOT NULL DEFAULT 'upload',
      mime_type TEXT NOT NULL DEFAULT '',
      file_path TEXT NOT NULL DEFAULT '',
      external_url TEXT NOT NULL DEFAULT '',
      script_text TEXT NOT NULL DEFAULT '',
      source_page INTEGER,
      file_size INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS homework_sessions (
      id TEXT PRIMARY KEY,
      child_id TEXT NOT NULL,
      parent_id TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL DEFAULT 'other',
      mode TEXT CHECK(mode IS NULL OR mode IN ('guided','solo')),
      status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','ready','done')),
      images_json TEXT NOT NULL DEFAULT '[]',
      image_bytes INTEGER NOT NULL DEFAULT 0,
      questions_json TEXT NOT NULL DEFAULT '[]',
      chat_json TEXT NOT NULL DEFAULT '{}',
      answers_json TEXT NOT NULL DEFAULT '{}',
      result_json TEXT NOT NULL DEFAULT '',
      hints_used INTEGER NOT NULL DEFAULT 0,
      solutions_shown INTEGER NOT NULL DEFAULT 0,
      score INTEGER,
      total INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS homework_books (
      id TEXT PRIMARY KEY,
      parent_id TEXT NOT NULL,
      child_id TEXT NOT NULL,
      title TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      page_count INTEGER NOT NULL DEFAULT 0,
      page_offset INTEGER NOT NULL DEFAULT 0,
      term TEXT NOT NULL DEFAULT 'first' CHECK(term IN ('first','second','general')),
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_homework_books_child ON homework_books(child_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_homework_child ON homework_sessions(child_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_homework_parent ON homework_sessions(parent_id);
    CREATE INDEX IF NOT EXISTS idx_folders_parent ON folders(parent_id);
    CREATE INDEX IF NOT EXISTS idx_words_folder ON vocab_words(folder_id);
    CREATE INDEX IF NOT EXISTS idx_cards_folder ON study_cards(folder_id);
    CREATE INDEX IF NOT EXISTS idx_questions_folder ON questions(folder_id);
    CREATE INDEX IF NOT EXISTS idx_sources_folder ON lesson_sources(folder_id);
    CREATE INDEX IF NOT EXISTS idx_media_folder ON lesson_media(folder_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_created ON practice_sessions(created_at DESC);
  `);

  db.exec(LESSON_SUMMARIES_DDL);
  db.exec(SHARED_LIBRARY_DDL);
  db.exec(CONTENT_REPORTS_DDL);

  // Library books: homework_books is the single store of kept PDF originals, now keyed by grade library.
  const bookCols = db.prepare("PRAGMA table_info(homework_books)").all() as Array<{ name: string }>;
  for (const [col, ddl] of [
    ["library_id", "TEXT NOT NULL DEFAULT ''"],
    ["subject_type", "TEXT NOT NULL DEFAULT ''"],
    ["sha256", "TEXT NOT NULL DEFAULT ''"],
    ["origin", "TEXT NOT NULL DEFAULT 'homework'"],
    ["original_name", "TEXT NOT NULL DEFAULT ''"],
    ["term", "TEXT NOT NULL DEFAULT 'first' CHECK(term IN ('first','second','general'))"],
  ] as const) {
    if (!bookCols.some((c) => c.name === col)) db.exec(`ALTER TABLE homework_books ADD COLUMN ${col} ${ddl}`);
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_homework_books_library ON homework_books(library_id, created_at DESC)");

  const hwCols = db.prepare("PRAGMA table_info(homework_sessions)").all() as Array<{ name: string }>;
  if (!hwCols.some((c) => c.name === "annotations_json")) {
    db.exec("ALTER TABLE homework_sessions ADD COLUMN annotations_json TEXT NOT NULL DEFAULT '{}'");
  }

  // Safe migrations for multi-child & math subject CHECK constraint
  const folderCols = db.prepare("PRAGMA table_info(folders)").all() as Array<{ name: string }>;
  if (!folderCols.some((c) => c.name === "child_id")) {
    db.exec("ALTER TABLE folders ADD COLUMN child_id TEXT NOT NULL DEFAULT 'child-default'");
  }
  // Book cover: kept PDF whose first page covers the subject card ('' = icon fallback).
  if (!folderCols.some((c) => c.name === "cover_book_id")) {
    db.exec("ALTER TABLE folders ADD COLUMN cover_book_id TEXT NOT NULL DEFAULT ''");
  }
  // Phase 4 (terms & archiving): term on subjects/books. Additive only —
  // existing content defaults to term one; foundation and grade folders
  // are general and never archived. No content/progress is touched.
  if (!folderCols.some((c) => c.name === "term")) {
    db.exec("ALTER TABLE folders ADD COLUMN term TEXT NOT NULL DEFAULT 'first' CHECK(term IN ('first','second','general'))");
  }
  db.prepare(
    "UPDATE folders SET term = 'general' WHERE term <> 'general' AND (child_id = ? OR kind = 'grade')"
  ).run(FOUNDATION_LIBRARY_ID);
  db.prepare(
    "UPDATE homework_books SET term = 'general' WHERE term <> 'general' AND library_id = ?"
  ).run(FOUNDATION_LIBRARY_ID);

  const foldersSchemaRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'folders'")
    .get() as { sql?: string } | undefined;
  if (foldersSchemaRow?.sql && !foldersSchemaRow.sql.includes("'math'")) {
    db.exec("PRAGMA foreign_keys = OFF");
    try {
      db.exec(`
        BEGIN TRANSACTION;
        CREATE TABLE folders_new (
          id TEXT PRIMARY KEY,
          parent_id TEXT REFERENCES folders(id) ON DELETE CASCADE,
          child_id TEXT NOT NULL DEFAULT 'child-default',
          name TEXT NOT NULL,
          kind TEXT NOT NULL CHECK(kind IN ('grade','subject','unit')),
          subject_type TEXT NOT NULL DEFAULT 'english' CHECK(subject_type IN ('english','arabic','science','social','math','other')),
          grade_level TEXT NOT NULL DEFAULT '',
          color TEXT NOT NULL DEFAULT '#2457A7',
          icon TEXT NOT NULL DEFAULT 'book',
          description TEXT NOT NULL DEFAULT '',
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          cover_book_id TEXT NOT NULL DEFAULT '',
          term TEXT NOT NULL DEFAULT 'first' CHECK(term IN ('first','second','general'))
        );
        INSERT INTO folders_new (
          id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at, cover_book_id, term
        )
        SELECT
          id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at, cover_book_id, term
        FROM folders;
        DROP TABLE folders;
        ALTER TABLE folders_new RENAME TO folders;
        COMMIT;
      `);
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    } finally {
      db.exec("PRAGMA foreign_keys = ON");
    }
  }
  const sessionCols = db.prepare("PRAGMA table_info(practice_sessions)").all() as Array<{ name: string }>;
  if (!sessionCols.some((c) => c.name === "child_id")) {
    db.exec("ALTER TABLE practice_sessions ADD COLUMN child_id TEXT NOT NULL DEFAULT 'child-default'");
  }

  // Safe migrations for page-level splitting (source_page column)
  for (const tbl of ["vocab_words", "study_cards", "questions"] as const) {
    const cols = db.prepare(`PRAGMA table_info(${tbl})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === "source_page")) {
      db.exec(`ALTER TABLE ${tbl} ADD COLUMN source_page INTEGER`);
    }
  }

  // Safe migration: allow 'pending' parent status (approval flow), 'teacher'
  // role (teacher classes), + session_version column
  const parentsSchemaRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'parents'")
    .get() as { sql?: string } | undefined;
  if (
    parentsSchemaRow?.sql &&
    (!parentsSchemaRow.sql.includes("'pending'") || !parentsSchemaRow.sql.includes("'teacher'"))
  ) {
    const parentCols = db.prepare("PRAGMA table_info(parents)").all() as Array<{ name: string }>;
    const hasSv = parentCols.some((c) => c.name === "session_version");
    db.exec("PRAGMA foreign_keys = OFF");
    try {
      db.exec(`
        BEGIN TRANSACTION;
        CREATE TABLE parents_new (
          id TEXT PRIMARY KEY,
          google_sub TEXT UNIQUE,
          email TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL DEFAULT '',
          avatar_url TEXT NOT NULL DEFAULT '',
          role TEXT NOT NULL DEFAULT 'parent' CHECK(role IN ('owner','parent','teacher')),
          status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled','pending')),
          created_at TEXT NOT NULL,
          last_login_at TEXT NOT NULL,
          session_version INTEGER NOT NULL DEFAULT 0
        );
        INSERT INTO parents_new (id, google_sub, email, name, avatar_url, role, status, created_at, last_login_at, session_version)
        SELECT id, google_sub, email, name, avatar_url, role, status, created_at, last_login_at, ${hasSv ? "session_version" : "0"}
        FROM parents;
        DROP TABLE parents;
        ALTER TABLE parents_new RENAME TO parents;
        COMMIT;
      `);
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    } finally {
      db.exec("PRAGMA foreign_keys = ON");
    }
  }

  // Safe migrations for per-student login credentials & multi-parent ownership
  const childrenCols = db.prepare("PRAGMA table_info(children)").all() as Array<{ name: string }>;
  if (!childrenCols.some((c) => c.name === "parent_id")) {
    db.exec("ALTER TABLE children ADD COLUMN parent_id TEXT NOT NULL DEFAULT 'parent-owner'");
  }
  if (!childrenCols.some((c) => c.name === "username")) {
    db.exec("ALTER TABLE children ADD COLUMN username TEXT");
  }
  if (!childrenCols.some((c) => c.name === "password_salt")) {
    db.exec("ALTER TABLE children ADD COLUMN password_salt TEXT");
  }
  if (!childrenCols.some((c) => c.name === "password_hash")) {
    db.exec("ALTER TABLE children ADD COLUMN password_hash TEXT");
  }
  if (!childrenCols.some((c) => c.name === "daily_goal_xp")) {
    db.exec("ALTER TABLE children ADD COLUMN daily_goal_xp INTEGER NOT NULL DEFAULT 40");
  }
  // Phase 5: daily goal can be XP points or a question count (additive only).
  if (!childrenCols.some((c) => c.name === "daily_goal_type")) {
    db.exec("ALTER TABLE children ADD COLUMN daily_goal_type TEXT NOT NULL DEFAULT 'xp'");
  }
  if (!childrenCols.some((c) => c.name === "daily_goal_questions")) {
    db.exec("ALTER TABLE children ADD COLUMN daily_goal_questions INTEGER NOT NULL DEFAULT 20");
  }
  if (!childrenCols.some((c) => c.name === "can_upload_lectures")) {
    db.exec("ALTER TABLE children ADD COLUMN can_upload_lectures INTEGER NOT NULL DEFAULT 0");
  }
  if (!childrenCols.some((c) => c.name === "can_add_sources")) {
    db.exec("ALTER TABLE children ADD COLUMN can_add_sources INTEGER NOT NULL DEFAULT 1");
  }
  if (!childrenCols.some((c) => c.name === "can_generate_ai")) {
    db.exec("ALTER TABLE children ADD COLUMN can_generate_ai INTEGER NOT NULL DEFAULT 0");
    const uniKids = db.prepare("SELECT id, grade_level FROM children").all() as Array<{
      id: string;
      grade_level: string;
    }>;
    const markUni = db.prepare("UPDATE children SET can_generate_ai = 1 WHERE id = ?");
    for (const kid of uniKids) {
      if (isUniversityGrade(kid.grade_level)) markUni.run(kid.id);
    }
  }

  // Phase 1 (student profile): gender / birth_date / appearance_json.
  // Additive only; existing students stay NULL/empty until the parent fills
  // them once — nothing is inferred from names or grades here.
  if (!childrenCols.some((c) => c.name === "gender")) {
    db.exec("ALTER TABLE children ADD COLUMN gender TEXT CHECK(gender IS NULL OR gender IN ('boy','girl'))");
  }
  if (!childrenCols.some((c) => c.name === "birth_date")) {
    db.exec("ALTER TABLE children ADD COLUMN birth_date TEXT");
  }
  if (!childrenCols.some((c) => c.name === "appearance_json")) {
    db.exec("ALTER TABLE children ADD COLUMN appearance_json TEXT NOT NULL DEFAULT '{}'");
  }
  // Phase 4 (terms): per-student current term. Default term one; only the
  // parent's «بدء الترم الثاني» button moves a student — never a date.
  if (!childrenCols.some((c) => c.name === "current_term")) {
    db.exec("ALTER TABLE children ADD COLUMN current_term INTEGER NOT NULL DEFAULT 1 CHECK(current_term IN (1,2))");
  }
  if (!childrenCols.some((c) => c.name === "show_first_term")) {
    db.exec("ALTER TABLE children ADD COLUMN show_first_term INTEGER NOT NULL DEFAULT 0");
  }

  const sourceCols = db.prepare("PRAGMA table_info(lesson_sources)").all() as Array<{ name: string }>;
  if (!sourceCols.some((c) => c.name === "uploaded_by")) {
    db.exec("ALTER TABLE lesson_sources ADD COLUMN uploaded_by TEXT NOT NULL DEFAULT 'parent'");
  }
  if (!sourceCols.some((c) => c.name === "source_url")) {
    db.exec("ALTER TABLE lesson_sources ADD COLUMN source_url TEXT NOT NULL DEFAULT ''");
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_children_parent ON children(parent_id);
    CREATE INDEX IF NOT EXISTS idx_folders_child ON folders(child_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_child ON practice_sessions(child_id);
    CREATE INDEX IF NOT EXISTS idx_words_page ON vocab_words(folder_id, source_page);
    CREATE INDEX IF NOT EXISTS idx_cards_page ON study_cards(folder_id, source_page);
    CREATE INDEX IF NOT EXISTS idx_questions_page ON questions(folder_id, source_page);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_children_username ON children(LOWER(username)) WHERE username IS NOT NULL AND username != '';
  `);
}

function seedInitialData(db: DatabaseSync) {
  const now = new Date().toISOString();

  // Seed default settings if missing
  const existingChildName = db
    .prepare("SELECT value FROM app_settings WHERE key = 'child_name'")
    .get() as { value: string } | undefined;

  if (!existingChildName) {
    const defaults: Array<[string, string]> = [
      ["child_name", "بطل المذاكرة"],
      ["gemini_model", process.env.GEMINI_MODEL || "gemini-3.8-flash"],
      ["gemini_extract_model", process.env.GEMINI_EXTRACT_MODEL || "gemini-3.8-flash"],
      ["gemini_smart_model", process.env.GEMINI_SMART_MODEL || "gemini-4-hydrogen"],
      ["tts_accent", "en-US"],
      ["sound_enabled", "1"],
      ["pin_configured", "0"],
    ];

    const insertSetting = db.prepare(
      "INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)"
    );
    for (const [k, v] of defaults) {
      insertSetting.run(k, v, now);
    }
  }

  // Ensure dual-model defaults exist on existing databases
  const insertDualDefaults = db.prepare(
    "INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)"
  );
  insertDualDefaults.run(
    "gemini_extract_model",
    process.env.GEMINI_EXTRACT_MODEL || "gemini-3.8-flash",
    now
  );
  insertDualDefaults.run(
    "gemini_smart_model",
    process.env.GEMINI_SMART_MODEL || "gemini-4-hydrogen",
    now
  );

  // Upgrade legacy / overloaded Gemini model defaults to fast Gemini 3.5 Flash Lite
  db.prepare(
    `UPDATE app_settings
     SET value = 'gemini-3.5-flash-lite', updated_at = ?
     WHERE key = 'gemini_model'
       AND value IN ('gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-pro', 'gemini-3.5-flash', 'gemini-4-hydrogen')`
  ).run(now);

  // Ensure owner parent record exists and owns existing children
  const ownerEmail = (process.env.OWNER_EMAIL || "owner@local").trim().toLowerCase();
  db.prepare(
    `INSERT OR IGNORE INTO parents (id, google_sub, email, name, avatar_url, role, status, created_at, last_login_at)
     VALUES ('parent-owner', NULL, ?, 'المالك', '', 'owner', 'active', ?, ?)`
  ).run(ownerEmail || "owner@local", now, now);
  if (process.env.OWNER_EMAIL?.trim()) {
    db.prepare(
      `UPDATE parents
       SET email = ?
       WHERE id = 'parent-owner' AND google_sub IS NULL AND email = 'owner@local'`
    ).run(ownerEmail);
  }

  // Ensure at least one child profile exists and backfill existing records
  const childrenCountRow = db.prepare("SELECT COUNT(*) AS cnt FROM children").get() as {
    cnt: number;
  };
  if (childrenCountRow.cnt === 0) {
    const savedNameRow = db
      .prepare("SELECT value FROM app_settings WHERE key = 'child_name'")
      .get() as { value: string } | undefined;
    db.prepare(
      `INSERT INTO children (id, parent_id, name, grade_level, avatar, color, sort_order, created_at)
       VALUES (?, 'parent-owner', ?, ?, ?, ?, 1, ?)`
    ).run(
      "child-default",
      savedNameRow?.value || "بطل المذاكرة",
      "الصف الرابع الابتدائي",
      "🦁",
      "#C44A20",
      now
    );
  }
  db.prepare("UPDATE children SET parent_id = 'parent-owner' WHERE parent_id IS NULL OR parent_id = ''").run();

  const firstChildRow = db
    .prepare("SELECT id FROM children ORDER BY sort_order ASC, created_at ASC LIMIT 1")
    .get() as { id: string } | undefined;
  const fallbackChildId = firstChildRow?.id || "child-default";
  db.prepare("UPDATE folders SET child_id = ? WHERE child_id IS NULL OR child_id = ''").run(
    fallbackChildId
  );
  db.prepare("UPDATE practice_sessions SET child_id = ? WHERE child_id IS NULL OR child_id = ''").run(
    fallbackChildId
  );

  // Seed starter folders once when folders table is empty
  const folderCountRow = db.prepare("SELECT COUNT(*) AS cnt FROM folders").get() as {
    cnt: number;
  };
  if (folderCountRow.cnt > 0) return;

  const gradeId = "grade-4-primary";
  const enSubjectId = "subj-english-g4";
  const enUnitId = "unit-english-everyday";
  const sciSubjectId = "subj-science-g4";
  const sciUnitId = "unit-science-adaptation";
  const arSubjectId = "subj-arabic-g4";
  const socSubjectId = "subj-social-g4";

  const insertFolder = db.prepare(`
    INSERT INTO folders (id, parent_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertFolder.run(
    gradeId,
    null,
    "الصف الرابع الابتدائي",
    "grade",
    "other",
    "الصف الرابع الابتدائي",
    "#C44A20",
    "graduation-cap",
    "مواد ودروس الفصل الدراسي المنظمة بالوحدات",
    1,
    now
  );

  insertFolder.run(
    enSubjectId,
    gradeId,
    "اللغة الإنجليزية",
    "subject",
    "english",
    "الصف الرابع الابتدائي",
    "#2457A7",
    "languages",
    "حفظ الكلمات بالنطق الصحيح والألعاب التفاعلية",
    1,
    now
  );

  insertFolder.run(
    enUnitId,
    enSubjectId,
    "Unit 1: Everyday Words",
    "unit",
    "english",
    "الصف الرابع الابتدائي",
    "#2457A7",
    "book-open",
    "كلمات أساسية شائعة مع النطق الصوتي والمقاطع والأمثلة",
    1,
    now
  );

  insertFolder.run(
    sciSubjectId,
    gradeId,
    "العلوم",
    "subject",
    "science",
    "الصف الرابع الابتدائي",
    "#146B5E",
    "flask",
    "ملخصات المفاهيم العلمية والاختبارات التفاعلية",
    2,
    now
  );

  insertFolder.run(
    sciUnitId,
    sciSubjectId,
    "الدرس الأول: التكيف والبقاء",
    "unit",
    "science",
    "الصف الرابع الابتدائي",
    "#146B5E",
    "leaf",
    "كيف تتكيف الكائنات الحية مع بيئاتها المختلفة",
    1,
    now
  );

  insertFolder.run(
    arSubjectId,
    gradeId,
    "اللغة العربية",
    "subject",
    "arabic",
    "الصف الرابع الابتدائي",
    "#B85C38",
    "feather",
    "القراءة والنصوص والقواعد النحوية — أضف دروسك من «إضافة دروس / PDF»",
    3,
    now
  );

  insertFolder.run(
    socSubjectId,
    gradeId,
    "الدراسات الاجتماعية",
    "subject",
    "social",
    "الصف الرابع الابتدائي",
    "#9A6B16",
    "globe",
    "الجغرافيا والتاريخ والخرائط — أضف دروسك من «إضافة دروس / PDF»",
    4,
    now
  );

  const insertWord = db.prepare(`
    INSERT INTO vocab_words (
      id, folder_id, word, meaning_ar, phonetic_ar, syllables, part_of_speech,
      example_en, example_ar, emoji, difficulty, mastery_level, correct_count, wrong_count, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?)
  `);

  const starterWords = [
    ["w-en-1", "elephant", "فيل", "إي-لِ-فانت", "el·e·phant", "noun", "The elephant has a long trunk.", "الفيل لديه خرطوم طويل.", "🐘", 1],
    ["w-en-2", "breakfast", "وجبة الإفطار", "بْرِيك-فاست", "break·fast", "noun", "I eat cheese and bread for breakfast.", "أتناول الجبن والخبز في الإفطار.", "🍳", 1],
    ["w-en-3", "mountain", "جبل", "ماوْن-تِن", "moun·tain", "noun", "We climbed a high mountain.", "تسلقنا جبلاً عالياً.", "⛰️", 2],
    ["w-en-4", "library", "مكتبة", "لاي-بْرَ-ري", "li·brar·y", "noun", "She reads stories in the library.", "هي تقرأ القصص في المكتبة.", "📚", 2],
    ["w-en-5", "discover", "يكتشف", "دِس-كَا-ڤَر", "dis·cov·er", "verb", "Scientists discover amazing things.", "يكتشف العلماء أشياء مدهشة.", "🔍", 2],
    ["w-en-6", "delicious", "لذيذ", "دِي-لِ-شَس", "de·li·cious", "adjective", "This mango juice is delicious!", "عصير المانجو هذا لذيذ!", "🥭", 2],
    ["w-en-7", "neighbor", "جار", "نِي-بَر", "neigh·bor", "noun", "Our neighbor is very kind.", "جارنا لطيف جداً.", "🏡", 2],
    ["w-en-8", "protect", "يحمي", "بْرو-تِكْت", "pro·tect", "verb", "We must protect our environment.", "يجب أن نحمي بيئتنا.", "🛡️", 2],
  ] as const;

  for (const [id, word, meaning, phonetic, syl, pos, exEn, exAr, emoji, diff] of starterWords) {
    insertWord.run(id, enUnitId, word, meaning, phonetic, syl, pos, exEn, exAr, emoji, diff, now);
  }

  const insertQuestion = db.prepare(`
    INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const enQuestions = [
    ["q-en-1", "mcq", "ما معنى كلمة (delicious) باللغة العربية؟", JSON.stringify(["لذيذ", "خطير", "سريع", "قديم"]), "لذيذ", "كلمة delicious صفة معناها لذيذ مثل: This food is delicious.", 1],
    ["q-en-2", "mcq", "أي كلمة إنجليزية تعني (يكتشف)؟", JSON.stringify(["protect", "discover", "climb", "sleep"]), "discover", "discover معناها يكتشف، أما protect فمعناها يحمي.", 1],
    ["q-en-3", "fill_blank", "أكمل الجملة: She reads books in the ______. (مكتبة)", JSON.stringify([]), "library", "المكان الذي نقرأ فيه الكتب هو library (مكتبة).", 2],
    ["q-en-4", "true_false", "كلمة (neighbor) تعني جبل.", JSON.stringify(["صح", "خطأ"]), "خطأ", "neighbor معناها جار، أما جبل فمعناها mountain.", 1],
  ] as const;

  for (const [id, type, prompt, opts, ans, exp, diff] of enQuestions) {
    insertQuestion.run(id, enUnitId, type, prompt, opts, ans, exp, diff, now);
  }

  const insertCard = db.prepare(`
    INSERT INTO study_cards (id, folder_id, front, back, hint, mastery_level, created_at)
    VALUES (?, ?, ?, ?, ?, 0, ?)
  `);

  const sciCards = [
    ["c-sci-1", "ما المقصود بالتكيف (Adaptation)؟", "هو تغير في سلوك أو تركيب الكائن الحي يساعده على البقاء والتكاثر في بيئته.", "تذكر: الجمل وثعلب الفنك"],
    ["c-sci-2", "التكيف التركيبي", "تغير يحدث في تركيب جسم الحيوان نفسه، مثل الفراء الأبيض للدب القطبي أو الأرجل الطويلة.", "جزء من الجسم نفسه"],
    ["c-sci-3", "التكيف السلوكي", "تغير في تصرف أو سلوك الحيوان، مثل هجرة الطيور أو اختباء السحالي في الظل وقت الحر.", "تصرف يقوم به الحيوان"],
    ["c-sci-4", "أهمية التخفي (Camouflage)", "يساعد الحيوان على الاختباء من الأعداء أو التسلل لصيد الفريسة عن طريق التشابه مع لون البيئة.", "مثل الحرباء والدب القطبي"],
  ] as const;

  for (const [id, front, back, hint] of sciCards) {
    insertCard.run(id, sciUnitId, front, back, hint, now);
  }

  const sciQuestions = [
    ["q-sci-1", "mcq", "الفراء الأبيض السميك للدب القطبي يُعد مثالاً على:", JSON.stringify(["التكيف التركيبي", "التكيف السلوكي", "الهجرة الموسمية", "التنفس الخيشومي"]), "التكيف التركيبي", "لأن الفراء جزء من تركيب جسم الدب القطبي يساعده على الدفء والتخفي في الثلج.", 1],
    ["q-sci-2", "mcq", "اختباء ثعلب الفنك في الجحور نهاراً لتجنب الحر يُعتبر:", JSON.stringify(["تكيفاً سلوكياً", "تكيفاً تركيبياً", "انقراضاً", "تغذية"]), "تكيفاً سلوكياً", "الاختباء في الجحر تصرف وسلوك يقوم به الحيوان وليس جزءاً من تركيب جسمه.", 1],
    ["q-sci-3", "true_false", "تساعد الأذن الطويلة لثعلب الفنك على فقدان الحرارة الزائدة وتبريد جسمه في الصحراء.", JSON.stringify(["صح", "خطأ"]), "صح", "الأذن الكبيرة تعمل كمبرد طبيعي لتخفيف حرارة الجسم في البيئة الصحراوية.", 1],
    ["q-sci-4", "true_false", "هجرة الطيور في الشتاء بحثاً عن الدفء تُعد تكيفاً تركيبياً.", JSON.stringify(["صح", "خطأ"]), "خطأ", "هجرة الطيور هي تكيف سلوكي لأنها تصرف تقوم به الطيور.", 1],
    ["q-sci-5", "fill_blank", "القدرة على الاندماج مع البيئة المحيطة للاختباء من الأعداء تُسمى ______.", JSON.stringify([]), "التخفي", "التخفي يساعد الكائن الحي على البقاء بعيداً عن المفترسات أو اصطياد فرائسه.", 2],
  ] as const;

  for (const [id, type, prompt, opts, ans, exp, diff] of sciQuestions) {
    insertQuestion.run(id, sciUnitId, type, prompt, opts, ans, exp, diff, now);
  }

  db.prepare(`
    INSERT INTO lesson_sources (id, folder_id, source_name, source_type, summary_text, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    "src-sci-1",
    sciUnitId,
    "ملخص الدرس الأول: التكيف والبقاء",
    "text",
    "التكيف هو سمة تساعد الكائن الحي على البقاء في بيئته. ينقسم إلى تكيف تركيبي (مثل فراء الدب القطبي وأذن ثعلب الفنك) وتكيف سلوكي (مثل هجرة الطيور واختباء السحالي في الظل). التخفي يساعد الحيوانات على الاختباء.",
    now
  );
}

export function parseLessonPageRange(description: string): { start: number; end: number } | null {
  const m = String(description || "").match(/(\d{1,4})\s*(?:–|—|-|إلى|to)\s*(\d{1,4})/);
  if (!m) return null;
  const start = Number(m[1]);
  const end = Number(m[2]);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start) return null;
  return { start, end };
}

export function repairEmptySubLessonFolders(db: DatabaseSync): {
  unitsRepaired: number;
  movedWords: number;
  movedCards: number;
  movedQuestions: number;
} {
  let unitsRepaired = 0;
  let movedWords = 0;
  let movedCards = 0;
  let movedQuestions = 0;

  const parentUnits = db
    .prepare(
      `SELECT DISTINCT p.id AS id
       FROM folders p
       WHERE EXISTS (SELECT 1 FROM folders c WHERE c.parent_id = p.id AND c.kind = 'unit')`
    )
    .all() as Array<{ id: string }>;

  for (const unit of parentUnits) {
    const children = db
      .prepare("SELECT id, description FROM folders WHERE parent_id = ? AND kind = 'unit'")
      .all(unit.id) as Array<{ id: string; description: string }>;
    if (children.length === 0) continue;

    // Only repair units where ALL sub-lessons are currently empty and parent holds items
    let childrenTotal = 0;
    for (const ch of children) {
      for (const tbl of ["vocab_words", "study_cards", "questions"] as const) {
        const cntRow = db
          .prepare(`SELECT COUNT(*) AS c FROM ${tbl} WHERE folder_id = ?`)
          .get(ch.id) as { c: number };
        childrenTotal += Number(cntRow.c || 0);
      }
    }
    if (childrenTotal > 0) continue;

    let parentTotal = 0;
    for (const tbl of ["vocab_words", "study_cards", "questions"] as const) {
      const cntRow = db
        .prepare(`SELECT COUNT(*) AS c FROM ${tbl} WHERE folder_id = ?`)
        .get(unit.id) as { c: number };
      parentTotal += Number(cntRow.c || 0);
    }
    if (parentTotal === 0) continue;

    const sortedRanges = children
      .map((ch) => {
        const range = parseLessonPageRange(ch.description);
        return range ? { id: ch.id, start: range.start, end: range.end } : null;
      })
      .filter((x): x is { id: string; start: number; end: number } => x !== null)
      .sort((a, b) => a.start - b.start);

    if (sortedRanges.length === 0) continue;

    const matchChild = (sourcePage: number | null): string | null => {
      if (sourcePage === null || !Number.isFinite(sourcePage)) return null;
      const direct = sortedRanges.find((r) => r.start <= sourcePage && sourcePage <= r.end);
      if (direct) return direct.id;
      if (sourcePage >= sortedRanges[0].start - 2 && sourcePage < sortedRanges[0].start) {
        return sortedRanges[0].id;
      }
      for (let i = 0; i < sortedRanges.length - 1; i++) {
        if (sortedRanges[i].end < sourcePage && sourcePage < sortedRanges[i + 1].start) {
          return sortedRanges[i].id;
        }
      }
      return null;
    };

    db.exec("BEGIN TRANSACTION");
    try {
      let unitMoved = 0;
      for (const tbl of ["vocab_words", "study_cards", "questions"] as const) {
        const rows = db
          .prepare(`SELECT id, source_page FROM ${tbl} WHERE folder_id = ?`)
          .all(unit.id) as Array<{ id: string; source_page: number | null }>;
        const updateStmt = db.prepare(`UPDATE ${tbl} SET folder_id = ? WHERE id = ?`);
        for (const r of rows) {
          const targetId = matchChild(r.source_page);
          if (!targetId) continue;
          updateStmt.run(targetId, r.id);
          unitMoved += 1;
          if (tbl === "vocab_words") movedWords += 1;
          else if (tbl === "study_cards") movedCards += 1;
          else movedQuestions += 1;
        }
      }
      db.exec("COMMIT");
      if (unitMoved > 0) unitsRepaired += 1;
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  return { unitsRepaired, movedWords, movedCards, movedQuestions };
}

export function getDb(): DatabaseSync {
  if (!globalThis.__rafeeqDb) {
    const dbPath = getDatabasePath();
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const db = new DatabaseSync(dbPath);
    createSchema(db);
    runMigrations(db);
    ensureSearchIndex(db);
    seedInitialData(db);
    ensureFoundationSeed(db);
    repairEmptySubLessonFolders(db);
    globalThis.__rafeeqDb = db;
  }
  return globalThis.__rafeeqDb;
}

/** Closes the singleton SQLite handle (used by test cleanup and shutdown). */
export function closeDb(): void {
  const db = globalThis.__rafeeqDb;
  if (db) {
    try {
      db.close();
    } catch {
      // ignore if already closed
    }
    globalThis.__rafeeqDb = undefined;
  }
  globalThis.__rafeeqSearchFtsReady = undefined;
}

export function getSetting(key: string): string | null {
  const db = getDb();
  const row = db.prepare("SELECT value FROM app_settings WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string) {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(key, value, now);
}

function toPublicParentAccount(row: Record<string, unknown>): ParentAccount {
  return {
    id: String(row.id),
    email: String(row.email || ""),
    name: String(row.name || ""),
    avatar_url: String(row.avatar_url || ""),
    role: row.role === "owner" ? "owner" : row.role === "teacher" ? "teacher" : "parent",
    status: row.status === "disabled" ? "disabled" : row.status === "pending" ? "pending" : "active",
    created_at: String(row.created_at || ""),
    last_login_at: String(row.last_login_at || ""),
  };
}

export function getParentById(id: string): ParentAccount | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM parents WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? toPublicParentAccount(row) : null;
}

export function getAllParentsWithStats(): ParentAccount[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM parents
       ORDER BY CASE WHEN role = 'owner' THEN 0 WHEN status = 'pending' THEN 1 ELSE 2 END ASC, created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const childAgg = db
    .prepare("SELECT parent_id, COUNT(*) AS cnt FROM children GROUP BY parent_id")
    .all() as Array<{ parent_id: string; cnt: number }>;

  const folderAgg = db
    .prepare(
      `SELECT c.parent_id AS parent_id, COUNT(f.id) AS cnt
       FROM folders f
       JOIN children c ON f.child_id = c.id
       GROUP BY c.parent_id`
    )
    .all() as Array<{ parent_id: string; cnt: number }>;

  const wordAgg = db
    .prepare(
      `SELECT c.parent_id AS parent_id, COUNT(w.id) AS cnt
       FROM vocab_words w
       JOIN folders f ON w.folder_id = f.id
       JOIN children c ON f.child_id = c.id
       GROUP BY c.parent_id`
    )
    .all() as Array<{ parent_id: string; cnt: number }>;

  const mediaAgg = db
    .prepare(
      `SELECT c.parent_id AS parent_id, COALESCE(SUM(m.file_size), 0) AS total
       FROM lesson_media m
       JOIN folders f ON m.folder_id = f.id
       JOIN children c ON f.child_id = c.id
       GROUP BY c.parent_id`
    )
    .all() as Array<{ parent_id: string; total: number }>;
  const mMap = new Map(mediaAgg.map((r) => [r.parent_id, Number(r.total || 0)]));

  const cMap = new Map(childAgg.map((r) => [r.parent_id, Number(r.cnt || 0)]));
  const fMap = new Map(folderAgg.map((r) => [r.parent_id, Number(r.cnt || 0)]));
  const wMap = new Map(wordAgg.map((r) => [r.parent_id, Number(r.cnt || 0)]));

  return rows.map((row) => {
    const p = toPublicParentAccount(row);
    return {
      ...p,
      children_count: cMap.get(p.id) || 0,
      folders_count: fMap.get(p.id) || 0,
      words_count: wMap.get(p.id) || 0,
      media_bytes: mMap.get(p.id) || 0,
    };
  });
}

export function updateParentStatus(
  parentId: string,
  status: ParentStatus
): { ok: boolean; parent?: ParentAccount; error?: string } {
  const db = getDb();
  const existing = getParentById(parentId);
  if (!existing) {
    return { ok: false, error: "حساب ولي الأمر غير موجود" };
  }
  if (existing.role === "owner") {
    return { ok: false, error: "لا يمكن تعطيل حساب المالك" };
  }
  if (status === "active") {
    db.prepare("UPDATE parents SET status = ? WHERE id = ?").run(status, parentId);
  } else {
    db.prepare(
      "UPDATE parents SET status = ?, session_version = session_version + 1 WHERE id = ?"
    ).run(status, parentId);
  }
  return { ok: true, parent: getParentById(parentId) || undefined };
}

/** Starter student profile + subject folders for a newly approved parent. */
function seedStarterChild(parentId: string, parentName: string) {
  const firstWord = (parentName || "").split(/\s+/)[0] || "";
  createChild({
    parent_id: parentId,
    name: firstWord ? `طالب ${firstWord}` : "بطل المذاكرة",
    grade_level: "الصف الرابع الابتدائي",
    avatar: "🦁",
    color: "#C44A20",
    createStarterFolders: true,
  });
}

/**
 * Owner-only account management: change role (parent <-> teacher) and/or
 * status. A role change or a non-active status bumps the session version so
 * existing sessions die immediately (a demoted/promoted account must sign in
 * again and land in the right place). Approving an account as an active
 * parent seeds the starter child if it has none yet — teachers never get one.
 */
export function updateParentRoleStatus(
  parentId: string,
  patch: { role?: "parent" | "teacher"; status?: ParentStatus }
): { ok: boolean; parent?: ParentAccount; error?: string } {
  const db = getDb();
  const existing = getParentById(parentId);
  if (!existing) return { ok: false, error: "الحساب غير موجود" };
  if (existing.role === "owner") return { ok: false, error: "لا يمكن تعديل حساب المالك" };
  const nextRole = patch.role ?? (existing.role === "teacher" ? "teacher" : "parent");
  const nextStatus = patch.status ?? existing.status;
  const roleChanged = nextRole !== existing.role;
  const revoke = roleChanged || nextStatus !== "active";
  db.prepare(
    `UPDATE parents SET role = ?, status = ?${revoke ? ", session_version = session_version + 1" : ""} WHERE id = ?`
  ).run(nextRole, nextStatus, parentId);
  if (nextRole === "parent" && nextStatus === "active") {
    const kids = db.prepare("SELECT COUNT(*) AS n FROM children WHERE parent_id = ?").get(parentId) as { n: number };
    if (Number(kids.n) === 0) seedStarterChild(parentId, existing.name);
  }
  return { ok: true, parent: getParentById(parentId) || undefined };
}

export function upsertGoogleParent(input: {
  googleSub: string;
  email: string;
  name: string;
  avatarUrl: string;
}): { ok: true; parent: ParentAccount; isNew: boolean } | { ok: false; disabled: true } {
  const db = getDb();
  const now = new Date().toISOString();
  const sub = input.googleSub.trim();
  const email = input.email.trim().toLowerCase();
  const name = (input.name || email.split("@")[0] || "ولي أمر").trim();
  const avatarUrl = (input.avatarUrl || "").trim();
  const configuredOwnerEmail = (process.env.OWNER_EMAIL || "").trim().toLowerCase();

  const existingBySubOrEmail = db
    .prepare("SELECT * FROM parents WHERE google_sub = ? OR LOWER(email) = LOWER(?) LIMIT 1")
    .get(sub, email) as Record<string, unknown> | undefined;

  if (existingBySubOrEmail) {
    const existing = toPublicParentAccount(existingBySubOrEmail);
    if (existing.status === "disabled") {
      return { ok: false, disabled: true };
    }
    const nextRole: ParentRole =
      existing.role === "owner" || (configuredOwnerEmail && configuredOwnerEmail === email)
        ? "owner"
        : existing.role === "teacher"
          ? "teacher" // a teacher signing in again is never demoted to parent
          : "parent";
    db.prepare(
      `UPDATE parents
       SET google_sub = COALESCE(google_sub, ?),
           email = ?,
           name = ?,
           avatar_url = ?,
           role = ?,
           status = CASE WHEN ? = 'owner' THEN 'active' ELSE status END,
           last_login_at = ?
       WHERE id = ?`
    ).run(sub, email, name, avatarUrl, nextRole, nextRole, now, existing.id);

    const updated = getParentById(existing.id)!;
    return { ok: true, parent: updated, isNew: false };
  }

  // Link the unclaimed 'parent-owner' slot ONLY to the configured owner
  // email. Never fall back to "first Google sign-in wins": if OWNER_EMAIL is
  // not configured, nobody is auto-promoted to owner through this path.
  const ownerRow = db.prepare("SELECT * FROM parents WHERE id = 'parent-owner'").get() as
    | Record<string, unknown>
    | undefined;

  if (ownerRow && !ownerRow.google_sub && configuredOwnerEmail && configuredOwnerEmail === email) {
    db.prepare(
      `UPDATE parents
       SET google_sub = ?, email = ?, name = ?, avatar_url = ?, role = 'owner', last_login_at = ?
       WHERE id = 'parent-owner'`
    ).run(sub, email, name, avatarUrl, now);
    const updated = getParentById("parent-owner")!;
    return { ok: true, parent: updated, isNew: false };
  }

  // Brand-new parent account
  const id = `par-${crypto.randomUUID().slice(0, 8)}`;
  const role: ParentRole =
    configuredOwnerEmail && configuredOwnerEmail === email ? "owner" : "parent";
  // New parents must be approved by the owner before they can use the app
  const initialStatus: ParentStatus = role === "owner" ? "active" : "pending";

  db.prepare(
    `INSERT INTO parents (id, google_sub, email, name, avatar_url, role, status, created_at, last_login_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, sub, email, name, avatarUrl, role, initialStatus, now, now);

  if (role === "owner") seedStarterChild(id, name);
  // A pending account gets NO starter child yet: the owner may approve it as
  // a teacher (teachers never get an auto child), and a parent approved later
  // gets the starter child at approval time (updateParentRoleStatus).

  const created = getParentById(id)!;
  return { ok: true, parent: created, isNew: true };
}

function toPublicChildProfile(row: Record<string, unknown>): ChildProfile {
  const username =
    typeof row.username === "string" && row.username.trim() ? row.username.trim() : null;
  const hasPassword = Boolean(row.password_hash && row.password_salt);
  return {
    id: String(row.id),
    parent_id: typeof row.parent_id === "string" ? row.parent_id : "parent-owner",
    name: String(row.name),
    grade_level: String(row.grade_level || ""),
    avatar: String(row.avatar || "🦁"),
    color: String(row.color || "#C44A20"),
    sort_order: Number(row.sort_order || 0),
    created_at: String(row.created_at || ""),
    username,
    has_password: hasPassword,
    can_upload_lectures: Number(row.can_upload_lectures || 0) === 1,
    can_add_sources: Number(row.can_add_sources ?? 1) === 1,
    can_generate_ai: Number(row.can_generate_ai || 0) === 1,
    gender: parseChildGender(row.gender),
    birth_date: typeof row.birth_date === "string" && row.birth_date ? row.birth_date : null,
    age_years: ageYearsFromBirthDate(
      typeof row.birth_date === "string" ? row.birth_date : null
    ),
    appearance: parseAppearanceJson(row.appearance_json),
    current_term: Number(row.current_term) === 2 ? 2 : 1,
    show_first_term: Number(row.show_first_term || 0) === 1,
  };
}

/**
 * Derive the companion character (رفيق/رفيقة) from a newly set/changed gender.
 * A later manual character change (store/settings) stays until gender itself
 * changes again. Creates the prefs table/column if this DB predates them.
 */
function syncCharacterFromGender(db: DatabaseSync, childId: string, gender: ChildGender) {
  db.exec(`CREATE TABLE IF NOT EXISTS child_display_prefs (
    child_id TEXT PRIMARY KEY,
    theme TEXT NOT NULL DEFAULT 'light',
    font_scale TEXT NOT NULL DEFAULT 'normal',
    companion TEXT NOT NULL DEFAULT 'full',
    character TEXT NOT NULL DEFAULT 'boy',
    student_theme TEXT NOT NULL DEFAULT 'retro',
    game_mode INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  )`);
  const cols = db.prepare("PRAGMA table_info(child_display_prefs)").all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === "character")) {
    db.exec("ALTER TABLE child_display_prefs ADD COLUMN character TEXT NOT NULL DEFAULT 'boy'");
  }
  db.prepare(
    `INSERT INTO child_display_prefs (child_id, character, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(child_id) DO UPDATE SET character = excluded.character, updated_at = excluded.updated_at`
  ).run(childId, gender, new Date().toISOString());
}

function normalizeStudentUsername(raw?: string | null): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  if (!/^[\p{L}\p{N}._-]{2,32}$/u.test(cleaned)) {
    throw new Error("اسم المستخدم يجب أن يكون من 2 إلى 32 حرفاً أو رقماً بدون مسافات");
  }
  return cleaned;
}

function hashStudentPassword(password: string): { salt: string; hash: string } {
  const pwd = String(password || "");
  if (pwd.length < 4 || pwd.length > 64) {
    throw new Error("كلمة المرور يجب أن تكون من 4 إلى 64 حرفاً أو رقماً");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = hashPinWithSalt(pwd, salt);
  return { salt, hash };
}

function isUsernameTaken(username: string, excludeChildId?: string): boolean {
  const db = getDb();
  const row = excludeChildId
    ? (db
        .prepare("SELECT id FROM children WHERE LOWER(username) = LOWER(?) AND id != ? LIMIT 1")
        .get(username, excludeChildId) as { id: string } | undefined)
    : (db
        .prepare("SELECT id FROM children WHERE LOWER(username) = LOWER(?) LIMIT 1")
        .get(username) as { id: string } | undefined);
  return Boolean(row);
}

export function getAllChildren(parentId?: string): ChildProfile[] {
  const db = getDb();
  const rows = parentId
    ? (db
        .prepare("SELECT * FROM children WHERE parent_id = ? ORDER BY sort_order ASC, created_at ASC")
        .all(parentId) as Array<Record<string, unknown>>)
    : (db
        .prepare("SELECT * FROM children ORDER BY sort_order ASC, created_at ASC")
        .all() as Array<Record<string, unknown>>);

  const folderAgg = db
    .prepare("SELECT child_id, COUNT(*) AS cnt FROM folders GROUP BY child_id")
    .all() as Array<{ child_id: string; cnt: number }>;

  const wordAgg = db
    .prepare(
      `SELECT f.child_id AS child_id, COUNT(w.id) AS cnt
       FROM vocab_words w
       JOIN folders f ON w.folder_id = f.id
       GROUP BY f.child_id`
    )
    .all() as Array<{ child_id: string; cnt: number }>;

  const starsAgg = db
    .prepare(
      "SELECT child_id, COALESCE(SUM(stars_earned), 0) AS total_stars FROM practice_sessions GROUP BY child_id"
    )
    .all() as Array<{ child_id: string; total_stars: number }>;

  const fMap = new Map(folderAgg.map((r) => [r.child_id, Number(r.cnt || 0)]));
  const wMap = new Map(wordAgg.map((r) => [r.child_id, Number(r.cnt || 0)]));
  const sMap = new Map(starsAgg.map((r) => [r.child_id, Number(r.total_stars || 0)]));

  return rows.map((row) => {
    const profile = toPublicChildProfile(row);
    const lib = gradeLibraryId(profile.grade_level);
    return {
      ...profile,
      library_id: lib,
      folders_count: (fMap.get(profile.id) || 0) + (fMap.get(lib) || 0),
      words_count: (wMap.get(profile.id) || 0) + (wMap.get(lib) || 0),
      total_stars: sMap.get(profile.id) || 0,
    };
  });
}

export function getChildById(id: string): ChildProfile | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM children WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? toPublicChildProfile(row) : null;
}

export function hasAnyStudentCredentials(): boolean {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id FROM children
       WHERE username IS NOT NULL AND TRIM(username) != ''
         AND password_hash IS NOT NULL AND TRIM(password_hash) != ''
         AND password_salt IS NOT NULL AND TRIM(password_salt) != ''
       LIMIT 1`
    )
    .get() as { id: string } | undefined;
  return Boolean(row);
}

export function getChildPasswordVersion(childId: string): string | null {
  const db = getDb();
  const row = db
    .prepare("SELECT password_hash, password_salt FROM children WHERE id = ?")
    .get(childId) as { password_hash?: string | null; password_salt?: string | null } | undefined;
  if (!row || !row.password_hash || !row.password_salt) return null;
  return passwordVersionFromHash(String(row.password_hash));
}

export function passwordVersionFromHash(hash: string): string {
  return crypto.createHash("sha256").update(`pv:${hash}`).digest("hex").slice(0, 16);
}

export function getLegacyChildPasswordVersion(childId: string): string | null {
  const db = getDb();
  const row = db
    .prepare("SELECT password_hash FROM children WHERE id = ?")
    .get(childId) as { password_hash?: string | null } | undefined;
  return row?.password_hash ? String(row.password_hash).slice(0, 12) : null;
}

export function verifyChildCredentials(
  username: string,
  password: string
): { child: ChildProfile; passwordVersion: string } | null {
  const cleanedUser = String(username || "").trim().toLowerCase();
  const pwd = String(password || "");
  if (!cleanedUser || !pwd) return null;

  const db = getDb();
  const row = db
    .prepare("SELECT * FROM children WHERE LOWER(username) = LOWER(?) LIMIT 1")
    .get(cleanedUser) as Record<string, unknown> | undefined;
  if (!row) return null;

  const salt = typeof row.password_salt === "string" ? row.password_salt : "";
  const storedHash = typeof row.password_hash === "string" ? row.password_hash : "";
  if (!salt || !storedHash) return null;

  const derived = crypto.scryptSync(pwd, salt, 32);
  const expected = Buffer.from(storedHash, "hex");
  if (derived.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(derived, expected)) return null;

  return {
    child: toPublicChildProfile(row),
    passwordVersion: passwordVersionFromHash(storedHash),
  };
}

// ---------------------------------------------------------------- shared per-grade library
//
// Books and generated content live once per grade in folders owned by a library id
// ("lib:m2" = الصف الثاني الإعدادي). Children only own their progress (word_progress,
// card_progress, attempts, sessions, badges, times tables) and their hidden-book list.

export const SHARED_LIBRARY_DDL = `
  CREATE TABLE IF NOT EXISTS word_progress (
    child_id TEXT NOT NULL,
    word_id TEXT NOT NULL REFERENCES vocab_words(id) ON DELETE CASCADE,
    mastery_level INTEGER NOT NULL DEFAULT 0,
    correct_count INTEGER NOT NULL DEFAULT 0,
    wrong_count INTEGER NOT NULL DEFAULT 0,
    next_review_at TEXT,
    updated_at TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (child_id, word_id)
  );
  CREATE INDEX IF NOT EXISTS idx_word_progress_word ON word_progress(word_id);
  CREATE TABLE IF NOT EXISTS card_progress (
    child_id TEXT NOT NULL,
    card_id TEXT NOT NULL REFERENCES study_cards(id) ON DELETE CASCADE,
    mastery_level INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (child_id, card_id)
  );
  CREATE INDEX IF NOT EXISTS idx_card_progress_card ON card_progress(card_id);
  CREATE TABLE IF NOT EXISTS child_hidden_folders (
    child_id TEXT NOT NULL,
    folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    hidden_at TEXT NOT NULL,
    PRIMARY KEY (child_id, folder_id)
  );
  CREATE TABLE IF NOT EXISTS child_hidden_books (
    child_id TEXT NOT NULL,
    book_id TEXT NOT NULL REFERENCES homework_books(id) ON DELETE CASCADE,
    hidden_at TEXT NOT NULL,
    PRIMARY KEY (child_id, book_id)
  );
`;

export function libraryIdForChild(childId: string | null | undefined): string | null {
  if (!childId) return null;
  const row = getDb().prepare("SELECT grade_level FROM children WHERE id = ?").get(childId) as
    | { grade_level: string }
    | undefined;
  return row ? gradeLibraryId(row.grade_level) : null;
}

/**
 * Folder owner ids a child can see: their own legacy folders, their grade's
 * shared library, and the foundation library (open to every child). */
export function contentOwnerIdsForChild(childId: string): string[] {
  const lib = libraryIdForChild(childId);
  return lib ? [childId, lib, FOUNDATION_LIBRARY_ID] : [childId, FOUNDATION_LIBRARY_ID];
}

export function childMayAccessOwner(ownerId: string | null | undefined, childId: string | null | undefined): boolean {
  if (!ownerId || !childId) return false;
  if (ownerId === childId) return true;
  if (isFoundationLibraryId(ownerId)) return true;
  return isLibraryOwnerId(ownerId) && libraryIdForChild(childId) === ownerId;
}

/** Parent may open content owned by one of their children or by the library of a grade one of their children is in. The owner admin may open every library. */
export function parentMayAccessOwner(ownerId: string | null | undefined, parentId: string | null | undefined): boolean {
  if (!ownerId || !parentId) return false;
  if (isLibraryOwnerId(ownerId)) {
    // Foundation subjects are for every child, so every parent may open them
    // (editing/deleting their folders stays owner-only, see folders/[id] route).
    if (isFoundationLibraryId(ownerId)) return true;
    const parent = getDb().prepare("SELECT role FROM parents WHERE id = ?").get(parentId) as
      | { role: string }
      | undefined;
    if (parent?.role === "owner") return true;
    const kids = getDb().prepare("SELECT grade_level FROM children WHERE parent_id = ?").all(parentId) as Array<{
      grade_level: string;
    }>;
    return kids.some((k) => gradeLibraryId(k.grade_level) === ownerId);
  }
  return getChildOwnerParentId(ownerId) === parentId;
}

export function getHiddenFolderIds(childId: string): string[] {
  return (
    getDb().prepare("SELECT folder_id FROM child_hidden_folders WHERE child_id = ?").all(childId) as Array<{
      folder_id: string;
    }>
  ).map((r) => r.folder_id);
}

export function setFolderHidden(childId: string, folderId: string, hidden: boolean) {
  const db = getDb();
  if (hidden) {
    db.prepare(
      "INSERT OR IGNORE INTO child_hidden_folders (child_id, folder_id, hidden_at) VALUES (?, ?, ?)"
    ).run(childId, folderId, new Date().toISOString());
  } else {
    db.prepare("DELETE FROM child_hidden_folders WHERE child_id = ? AND folder_id = ?").run(childId, folderId);
  }
}

/** Library PDF books this child unchecked in «اختيار كتبي» (per-child only). */
export function getHiddenBookIds(childId: string): string[] {
  return (
    getDb().prepare("SELECT book_id FROM child_hidden_books WHERE child_id = ?").all(childId) as Array<{
      book_id: string;
    }>
  ).map((r) => r.book_id);
}

export function setBookHidden(childId: string, bookId: string, hidden: boolean) {
  const db = getDb();
  if (hidden) {
    db.prepare(
      "INSERT OR IGNORE INTO child_hidden_books (child_id, book_id, hidden_at) VALUES (?, ?, ?)"
    ).run(childId, bookId, new Date().toISOString());
  } else {
    db.prepare("DELETE FROM child_hidden_books WHERE child_id = ? AND book_id = ?").run(childId, bookId);
  }
}

// ---------------------------------------------------------------- terms & archiving (phase 4)
//
// Archiving is visibility only, per student: after the parent starts term
// two, first-term subjects (and everything under them) are hidden from
// that student everywhere content is listed — subjects, library, search,
// today's tasks, study plans, mistake notebook, game. Nothing is deleted
// and points/XP/competition/honor/history/certificates/progress are never
// touched. «اختيار كتبي» hidden rows are a separate, independent choice:
// un-archiving never un-hides a book the student unchecked, and vice versa.

export function getChildTermState(childId: string): ChildTermState {
  const row = getDb()
    .prepare("SELECT current_term, show_first_term FROM children WHERE id = ?")
    .get(childId) as { current_term: number; show_first_term: number } | undefined;
  return normalizeTermState(row?.current_term, row?.show_first_term);
}

/** Parent-only state change (enforced by the API route). Returns the new state. */
export function setChildTermState(
  childId: string,
  patch: Partial<ChildTermState>
): ChildTermState {
  const next = { ...getChildTermState(childId), ...patch };
  if (next.currentTerm === 1) next.showFirstTerm = false;
  getDb()
    .prepare("UPDATE children SET current_term = ?, show_first_term = ? WHERE id = ?")
    .run(next.currentTerm, next.showFirstTerm ? 1 : 0, childId);
  return next;
}

/**
 * Effective term of every folder in a list: foundation content and grade
 * folders are always general; a unit inherits its subject book's term;
 * a subject carries its own. (Units keep a stored term too, used only
 * when a unit has no subject ancestor.)
 */
export function effectiveFolderTerms(
  folders: Array<Pick<Folder, "id" | "parent_id" | "child_id" | "kind"> & { term?: string }>
): Map<string, Term> {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const out = new Map<string, Term>();
  const resolve = (f: (typeof folders)[number], guard: Set<string>): Term => {
    const hit = out.get(f.id);
    if (hit) return hit;
    let term: Term;
    if (isFoundationLibraryId(f.child_id) || f.kind === "grade") {
      term = "general";
    } else if (f.kind === "subject") {
      term = normalizeTerm(f.term);
    } else {
      const parent = f.parent_id ? byId.get(f.parent_id) : undefined;
      term =
        parent && !guard.has(parent.id)
          ? resolve(parent, new Set([...guard, f.id]))
          : normalizeTerm(f.term);
      // A unit directly under a grade folder keeps its own term.
      if (parent?.kind === "grade") term = normalizeTerm(f.term);
    }
    out.set(f.id, term);
    return term;
  };
  for (const f of folders) resolve(f, new Set());
  return out;
}

/** Folder ids archived for this student by the term switch (descendants included via inheritance). */
export function archivedFolderIds(childId: string): Set<string> {
  const state = getChildTermState(childId);
  if (state.currentTerm === 1) return new Set();
  const folders = getAllFoldersRaw(childId);
  const terms = effectiveFolderTerms(folders);
  const out = new Set<string>();
  for (const f of folders) {
    if (isTermArchived(terms.get(f.id) || "first", state)) out.add(f.id);
  }
  return out;
}

/** Classify a subject folder (or standalone unit) into a term. Foundation/grade stay general. */
export function setFolderTerm(folderId: string, term: Term): boolean {
  const row = getDb()
    .prepare("SELECT child_id, kind FROM folders WHERE id = ?")
    .get(folderId) as { child_id: string; kind: string } | undefined;
  if (!row) return false;
  const effective: Term =
    isFoundationLibraryId(row.child_id) || row.kind === "grade" ? "general" : term;
  getDb().prepare("UPDATE folders SET term = ? WHERE id = ?").run(effective, folderId);
  invalidateFoldersCache();
  return true;
}

/**
 * Folder ids effectively hidden for a child: directly hidden folders plus
 * every descendant below them, plus (by default) term-archived folders.
 * Single source for search / weak words / due words / library filtering
 * so an unchecked or archived book never leaks through a unit.
 * Pass includeArchived=false for the «اختيار كتبي» choice alone (the
 * subjects page shows those behind its own toggle, archived never).
 */
export function effectiveHiddenFolderIds(
  childId: string,
  options?: { includeArchived?: boolean }
): Set<string> {
  const direct = new Set(getHiddenFolderIds(childId));
  const out = new Set<string>();
  if (direct.size > 0) {
    const all = getAllFoldersRaw(childId);
    const byParent = new Map<string, string[]>();
    for (const f of all) {
      if (!f.parent_id) continue;
      const list = byParent.get(f.parent_id) || [];
      list.push(f.id);
      byParent.set(f.parent_id, list);
    }
    const queue = [...direct];
    while (queue.length) {
      const id = queue.shift()!;
      if (out.has(id)) continue;
      out.add(id);
      for (const c of byParent.get(id) || []) queue.push(c);
    }
  }
  if (options?.includeArchived !== false) {
    for (const id of archivedFolderIds(childId)) out.add(id);
  }
  return out;
}

/** SQL fragment excluding effectively-hidden folders on `column` ('' when none). */
export function hiddenFolderExclusion(
  childId: string | null | undefined,
  column: string
): { clause: string; params: string[] } {
  if (!childId) return { clause: "", params: [] };
  const ids = [...effectiveHiddenFolderIds(childId)];
  if (ids.length === 0) return { clause: "", params: [] };
  return { clause: ` AND ${column} NOT IN (${ids.map(() => "?").join(",")})`, params: ids };
}

const WORD_CONTENT_COLS = [
  "id", "folder_id", "word", "meaning_ar", "phonetic_ar", "syllables", "part_of_speech",
  "example_en", "example_ar", "emoji", "difficulty", "source_page", "created_at",
];

/** Words with one child's progress overlaid. Takes one "?" param (the child id; "" = no progress). */
export function wordsWithProgressSql(): string {
  return `(SELECT ${WORD_CONTENT_COLS.map((c) => `vw.${c}`).join(", ")},
            COALESCE(wp.mastery_level, 0) AS mastery_level,
            COALESCE(wp.correct_count, 0) AS correct_count,
            COALESCE(wp.wrong_count, 0) AS wrong_count,
            wp.next_review_at AS next_review_at
          FROM vocab_words vw
          LEFT JOIN word_progress wp ON wp.word_id = vw.id AND wp.child_id = ?)`;
}

/** Cards with one child's mastery overlaid. Takes one "?" param (the child id). */
export function cardsWithProgressSql(): string {
  return `(SELECT sc.id, sc.folder_id, sc.front, sc.back, sc.hint, sc.source_page, sc.created_at,
            COALESCE(cp.mastery_level, 0) AS mastery_level
          FROM study_cards sc
          LEFT JOIN card_progress cp ON cp.card_id = sc.id AND cp.child_id = ?)`;
}

export function getCardMastery(childId: string, cardId: string): number {
  const row = getDb()
    .prepare("SELECT mastery_level FROM card_progress WHERE child_id = ? AND card_id = ?")
    .get(childId, cardId) as { mastery_level: number } | undefined;
  return Number(row?.mastery_level || 0);
}

export function setCardMastery(childId: string, cardId: string, level: number) {
  getDb()
    .prepare(
      `INSERT INTO card_progress (child_id, card_id, mastery_level, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(child_id, card_id) DO UPDATE SET mastery_level = excluded.mastery_level, updated_at = excluded.updated_at`
    )
    .run(childId, cardId, level, new Date().toISOString());
}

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

export function createChild(input: {
  parent_id?: string;
  name: string;
  grade_level?: string;
  avatar?: string;
  color?: string;
  username?: string;
  password?: string;
  createStarterFolders?: boolean;
  gender?: ChildGender | null;
  birth_date?: string | null;
  appearance?: ChildAppearance;
}): ChildProfile {
  const db = getDb();
  const id = `ch-${crypto.randomUUID().slice(0, 8)}`;
  const parentId = (input.parent_id || "parent-owner").trim() || "parent-owner";
  const now = new Date().toISOString();
  const maxOrderRow = db
    .prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM children WHERE parent_id = ?")
    .get(parentId) as { m: number };

  const grade = canonicalGradeValue(input.grade_level || "الصف الرابع الابتدائي");
  const avatar = (input.avatar || "🦁").trim();
  const color = (input.color || "#C44A20").trim();

  const normalizedUsername = normalizeStudentUsername(input.username);
  const rawPassword = typeof input.password === "string" ? input.password : "";
  if (normalizedUsername && !rawPassword) {
    throw new Error("يرجى إدخال كلمة المرور مع اسم المستخدم");
  }
  if (!normalizedUsername && rawPassword) {
    throw new Error("يرجى إدخال اسم المستخدم مع كلمة المرور");
  }
  let pwdSalt: string | null = null;
  let pwdHash: string | null = null;
  if (normalizedUsername && rawPassword) {
    if (isUsernameTaken(normalizedUsername)) {
      throw new Error("اسم المستخدم مستخدم لطالب آخر بالفعل");
    }
    const hashed = hashStudentPassword(rawPassword);
    pwdSalt = hashed.salt;
    pwdHash = hashed.hash;
  }

  const gender = input.gender === undefined ? null : parseChildGender(input.gender);
  if (input.gender !== undefined && input.gender !== null && !gender) {
    throw new Error("الجنس لازم يكون ولد أو بنت");
  }
  const birthDate = normalizeBirthDate(input.birth_date ?? null);
  const appearanceJson = JSON.stringify(normalizeAppearance(input.appearance ?? {}));

  db.prepare(
    `INSERT INTO children (id, parent_id, name, grade_level, avatar, color, sort_order, username, password_salt, password_hash, can_generate_ai, gender, birth_date, appearance_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    parentId,
    input.name.trim(),
    grade,
    avatar,
    color,
    Number(maxOrderRow.m) + 1,
    normalizedUsername,
    pwdSalt,
    pwdHash,
    isUniversityGrade(grade) ? 1 : 0,
    gender,
    birthDate,
    appearanceJson,
    now
  );
  if (gender) syncCharacterFromGender(db, id, gender);

  const libraryId = gradeLibraryId(grade);
  const libraryHasContent = Boolean(
    db.prepare("SELECT 1 FROM folders WHERE child_id = ? LIMIT 1").get(libraryId)
  );
  if (input.createStarterFolders !== false && !libraryHasContent) {
    const gradeFolder = createFolder({
      parent_id: null,
      child_id: libraryId,
      name: grade || "المواد الدراسية",
      kind: "grade",
      subject_type: "other",
      grade_level: grade,
      color,
      icon: "graduation-cap",
      description: `مكتبة ${grade} المشتركة`,
    });

    const starterSubjects: Array<{
      name: string;
      subject_type: SubjectType;
      color: string;
      icon: string;
      desc: string;
    }> = [
      {
        name: "اللغة الإنجليزية",
        subject_type: "english",
        color: "#2457A7",
        icon: "languages",
        desc: "حفظ الكلمات بالنطق الصحيح والألعاب التفاعلية",
      },
      {
        name: "اللغة العربية",
        subject_type: "arabic",
        color: "#B85C38",
        icon: "feather",
        desc: "القراءة والنصوص والقواعد النحوية",
      },
      {
        name: "العلوم",
        subject_type: "science",
        color: "#146B5E",
        icon: "flask",
        desc: "ملخصات المفاهيم العلمية والاختبارات التفاعلية",
      },
      {
        name: "الدراسات الاجتماعية",
        subject_type: "social",
        color: "#9A6B16",
        icon: "globe",
        desc: "الجغرافيا والتاريخ والخرائط",
      },
      {
        name: "الرياضيات",
        subject_type: "math",
        color: "#6D28D9",
        icon: "calculator",
        desc: "القوانين والمسائل الحسابية وخطوات الحل",
      },
    ];

    for (const s of starterSubjects) {
      createFolder({
        parent_id: gradeFolder.id,
        child_id: libraryId,
        name: s.name,
        kind: "subject",
        subject_type: s.subject_type,
        grade_level: grade,
        color: s.color,
        icon: s.icon,
        description: s.desc,
      });
    }
  }

  const created = getChildById(id);
  if (!created) {
    throw new Error("تعذر قراءة ملف الطفل بعد إنشائه");
  }
  return created;
}

export function updateChild(
  id: string,
  input: {
    name?: string;
    grade_level?: string;
    avatar?: string;
    color?: string;
    username?: string;
    password?: string;
    clearCredentials?: boolean;
    can_upload_lectures?: boolean;
    can_add_sources?: boolean;
    can_generate_ai?: boolean;
    gender?: ChildGender | null;
    birth_date?: string | null;
    appearance?: ChildAppearance;
  }
): ChildProfile | null {
  const db = getDb();
  const existingRow = db.prepare("SELECT * FROM children WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existingRow) return null;

  const fields: string[] = [];
  const values: Array<string | null> = [];

  if (typeof input.name === "string" && input.name.trim()) {
    fields.push("name = ?");
    values.push(input.name.trim());
  }
  if (typeof input.grade_level === "string") {
    fields.push("grade_level = ?");
    values.push(canonicalGradeValue(input.grade_level));
  }
  if (typeof input.avatar === "string" && input.avatar.trim()) {
    fields.push("avatar = ?");
    values.push(input.avatar.trim());
  }
  if (typeof input.color === "string" && input.color.trim()) {
    fields.push("color = ?");
    values.push(input.color.trim());
  }
  if (typeof input.can_upload_lectures === "boolean") {
    fields.push("can_upload_lectures = ?");
    values.push(input.can_upload_lectures ? "1" : "0");
  }
  if (typeof input.can_add_sources === "boolean") {
    fields.push("can_add_sources = ?");
    values.push(input.can_add_sources ? "1" : "0");
  }
  if (typeof input.can_generate_ai === "boolean") {
    fields.push("can_generate_ai = ?");
    values.push(input.can_generate_ai ? "1" : "0");
  }
  let genderChangedTo: ChildGender | null = null;
  if (input.gender !== undefined) {
    const gender = input.gender === null ? null : parseChildGender(input.gender);
    if (input.gender !== null && !gender) throw new Error("الجنس لازم يكون ولد أو بنت");
    fields.push("gender = ?");
    values.push(gender);
    if (gender && gender !== parseChildGender(existingRow.gender)) genderChangedTo = gender;
  }
  if (input.birth_date !== undefined) {
    fields.push("birth_date = ?");
    values.push(normalizeBirthDate(input.birth_date));
  }
  if (input.appearance !== undefined) {
    fields.push("appearance_json = ?");
    values.push(JSON.stringify(normalizeAppearance(input.appearance)));
  }

  if (input.clearCredentials) {
    fields.push("username = NULL", "password_salt = NULL", "password_hash = NULL");
  } else {
    const existingHasPassword = Boolean(existingRow.password_hash && existingRow.password_salt);
    const existingUsername =
      typeof existingRow.username === "string" && existingRow.username.trim()
        ? existingRow.username.trim().toLowerCase()
        : null;

    const usernameProvided = input.username !== undefined;
    const nextUsername = usernameProvided
      ? normalizeStudentUsername(input.username)
      : existingUsername;
    const nextPassword = typeof input.password === "string" ? input.password : "";

    if (nextPassword && !nextUsername) {
      throw new Error("يرجى إدخال اسم مستخدم مع كلمة المرور");
    }
    if (nextUsername && !existingHasPassword && !nextPassword) {
      throw new Error("يرجى إدخال كلمة مرور مع اسم المستخدم");
    }

    if (usernameProvided) {
      if (nextUsername && isUsernameTaken(nextUsername, id)) {
        throw new Error("اسم المستخدم مستخدم لطالب آخر بالفعل");
      }
      fields.push("username = ?");
      values.push(nextUsername);
      if (!nextUsername && !nextPassword) {
        fields.push("password_salt = NULL", "password_hash = NULL");
      }
    }

    if (nextPassword) {
      const { salt, hash } = hashStudentPassword(nextPassword);
      fields.push("password_salt = ?", "password_hash = ?");
      values.push(salt, hash);
    }
  }

  if (fields.length > 0) {
    values.push(id);
    db.prepare(`UPDATE children SET ${fields.join(", ")} WHERE id = ?`).run(...values);
    if (genderChangedTo) syncCharacterFromGender(db, id, genderChangedTo);

    const first = db
      .prepare(
        "SELECT id FROM children WHERE parent_id = 'parent-owner' ORDER BY sort_order ASC, created_at ASC LIMIT 1"
      )
      .get() as { id: string } | undefined;
    if (first?.id === id && typeof input.name === "string" && input.name.trim()) {
      setSetting("child_name", input.name.trim());
    }
  }

  return getChildById(id);
}

export function deleteChild(
  id: string,
  parentId?: string
): { ok: boolean; error?: string; mediaFiles?: string[] } {
  const db = getDb();
  const existing = getChildById(id);
  if (!existing || (parentId && existing.parent_id !== parentId)) {
    return { ok: false, error: "ملف الطفل غير موجود" };
  }
  const ownerParentId = existing.parent_id || "parent-owner";
  const countRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM children WHERE parent_id = ?")
    .get(ownerParentId) as { cnt: number };
  if (countRow.cnt <= 1) {
    return { ok: false, error: "لا يمكن حذف آخر طفل؛ يجب وجود طفل واحد على الأقل." };
  }

  const mediaFiles = getMediaFilesForChild(id);
  db.prepare(
    "DELETE FROM lesson_media WHERE folder_id IN (SELECT id FROM folders WHERE child_id = ?)"
  ).run(id);
  db.prepare("DELETE FROM folders WHERE child_id = ?").run(id);
  db.prepare("DELETE FROM practice_sessions WHERE child_id = ?").run(id);
  db.prepare("DELETE FROM word_progress WHERE child_id = ?").run(id);
  db.prepare("DELETE FROM card_progress WHERE child_id = ?").run(id);
  db.prepare("DELETE FROM child_hidden_folders WHERE child_id = ?").run(id);
  db.prepare("DELETE FROM child_hidden_books WHERE child_id = ?").run(id);
  const hwRows = db
    .prepare("SELECT images_json FROM homework_sessions WHERE child_id = ?")
    .all(id) as Array<{ images_json: string }>;
  for (const r of hwRows) {
    try {
      for (const img of JSON.parse(r.images_json || "[]") as Array<{ file?: string }>) {
        if (img.file) mediaFiles.push(img.file);
      }
    } catch {
      // ignore corrupt rows
    }
  }
  db.prepare("DELETE FROM homework_sessions WHERE child_id = ?").run(id);
  // Library books belong to the grade library (shared with classmates): they stay when one student is removed.
  // Only legacy rows that never got a library id are removed with their child.
  const bookRows = db
    .prepare("SELECT id, file_path FROM homework_books WHERE child_id = ? AND library_id = ''")
    .all(id) as Array<{ id: string; file_path: string }>;
  for (const b of bookRows) {
    if (b.file_path) mediaFiles.push(b.file_path);
    const cacheDir = path.join(path.dirname(getDatabasePath()), "lesson-media", "book-cache", b.id.replace(/[^a-zA-Z0-9_-]/g, ""));
    try {
      fs.rmSync(cacheDir, { recursive: true, force: true });
    } catch {
      // cache is rebuildable
    }
  }
  db.prepare("DELETE FROM homework_books WHERE child_id = ? AND library_id = ''").run(id);
  db.prepare("DELETE FROM children WHERE id = ?").run(id);
  return { ok: true, mediaFiles };
}

export function getAllFoldersRaw(childId?: string): Folder[] {
  const cacheKey = childId || "__all";
  const cached = foldersCache().get(cacheKey);
  if (cached) return cached.slice();
  const db = getDb();
  let rows: Folder[];
  if (childId) {
    const owners = contentOwnerIdsForChild(childId);
    rows = db
      .prepare(
        `SELECT * FROM folders WHERE child_id IN (${owners.map(() => "?").join(",")}) ORDER BY sort_order ASC, created_at ASC`
      )
      .all(...owners) as unknown as Folder[];
  } else {
    rows = db
      .prepare("SELECT * FROM folders ORDER BY sort_order ASC, created_at ASC")
      .all() as unknown as Folder[];
  }
  foldersCache().set(cacheKey, rows);
  return rows.slice();
}

export function getDescendantFolderIds(rootFolderId: string): string[] {
  const all = getAllFoldersRaw();
  const byParent = new Map<string, string[]>();
  for (const f of all) {
    if (f.parent_id) {
      const list = byParent.get(f.parent_id) || [];
      list.push(f.id);
      byParent.set(f.parent_id, list);
    }
  }
  const result: string[] = [];
  const queue = [rootFolderId];
  const seen = new Set<string>();
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (seen.has(current)) continue;
    seen.add(current);
    result.push(current);
    const children = byParent.get(current) || [];
    for (const c of children) queue.push(c);
  }
  return result;
}

export function getFolderBreadcrumbs(folderId: string): Folder[] {
  const all = getAllFoldersRaw();
  const map = new Map(all.map((f) => [f.id, f]));
  const chain: Folder[] = [];
  let cur = map.get(folderId);
  const guard = new Set<string>();
  while (cur && !guard.has(cur.id)) {
    guard.add(cur.id);
    chain.unshift(cur);
    cur = cur.parent_id ? map.get(cur.parent_id) : undefined;
  }
  return chain;
}

export function getFoldersWithStats(childId?: string): FolderWithStats[] {
  const db = getDb();
  const all = getAllFoldersRaw(childId);

  const wordAgg = db
    .prepare(
      `SELECT folder_id,
              COUNT(*) AS total,
              SUM(CASE WHEN mastery_level >= 3 THEN 1 ELSE 0 END) AS mastered,
              SUM(CASE WHEN wrong_count > correct_count OR mastery_level <= 1 THEN 1 ELSE 0 END) AS weak
       FROM ${wordsWithProgressSql()} GROUP BY folder_id`
    )
    .all(childId || "") as Array<{ folder_id: string; total: number; mastered: number; weak: number }>;

  const cardAgg = db
    .prepare("SELECT folder_id, COUNT(*) AS total FROM study_cards GROUP BY folder_id")
    .all() as Array<{ folder_id: string; total: number }>;

  const qAgg = db
    .prepare("SELECT folder_id, COUNT(*) AS total FROM questions GROUP BY folder_id")
    .all() as Array<{ folder_id: string; total: number }>;

  const wordMap = new Map(wordAgg.map((r) => [r.folder_id, r]));
  const cardMap = new Map(cardAgg.map((r) => [r.folder_id, r.total]));
  const qMap = new Map(qAgg.map((r) => [r.folder_id, r.total]));

  const childrenMap = new Map<string, string[]>();
  for (const f of all) {
    if (f.parent_id) {
      const list = childrenMap.get(f.parent_id) || [];
      list.push(f.id);
      childrenMap.set(f.parent_id, list);
    }
  }

  const hiddenDirect = new Set(childId ? getHiddenFolderIds(childId) : []);
  const hiddenSet = childId
    ? effectiveHiddenFolderIds(childId, { includeArchived: false })
    : new Set<string>();
  const archivedSet = childId ? archivedFolderIds(childId) : new Set<string>();
  const folderTerms = effectiveFolderTerms(all);
  // Descendants from the in-memory children map — previously this reloaded
  // the whole folders table once per folder (315 full scans per request).
  const descendantsOf = (rootId: string): string[] => {
    const out: string[] = [];
    const queue = [rootId];
    const seen = new Set<string>();
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (seen.has(cur)) continue;
      seen.add(cur);
      out.push(cur);
      for (const c of childrenMap.get(cur) || []) queue.push(c);
    }
    return out;
  };
  return all.map((folder) => {
    const descIds = descendantsOf(folder.id);
    let words_count = 0;
    let mastered_words_count = 0;
    let weak_words_count = 0;
    let cards_count = 0;
    let questions_count = 0;

    for (const id of descIds) {
      const w = wordMap.get(id);
      if (w) {
        words_count += Number(w.total || 0);
        mastered_words_count += Number(w.mastered || 0);
        weak_words_count += Number(w.weak || 0);
      }
      cards_count += Number(cardMap.get(id) || 0);
      questions_count += Number(qMap.get(id) || 0);
    }

    return {
      ...folder,
      cover_url: folder.cover_book_id
        ? `/api/books/${encodeURIComponent(folder.cover_book_id)}/page/1?size=cover`
        : null,
      hidden: hiddenSet.has(folder.id),
      hidden_direct: hiddenDirect.has(folder.id),
      term: folderTerms.get(folder.id) || "first",
      archived: archivedSet.has(folder.id),
      shared: isLibraryOwnerId(folder.child_id),
      words_count,
      mastered_words_count,
      weak_words_count,
      cards_count,
      questions_count,
      children_count: (childrenMap.get(folder.id) || []).length,
    };
  });
}

export function normalizePageValue(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 5000) return null;
  return n;
}

function buildPageFilterSql(pages?: number[]): { clause: string; params: number[] } {
  if (!pages || pages.length === 0) {
    return { clause: "", params: [] };
  }
  const normalized = Array.from(
    new Set(
      pages
        .map((p) => Number(p))
        .filter((p) => Number.isInteger(p) && p >= 0 && p <= 5000)
    )
  );
  if (normalized.length === 0) {
    return { clause: "", params: [] };
  }
  const includeNull = normalized.includes(0);
  const posPages = normalized.filter((p) => p > 0);
  const parts: string[] = [];
  if (posPages.length > 0) {
    parts.push(`source_page IN (${posPages.map(() => "?").join(",")})`);
  }
  if (includeNull) {
    parts.push("source_page IS NULL");
  }
  return {
    clause: ` AND (${parts.join(" OR ")})`,
    params: posPages,
  };
}

export function getWordsByFolder(
  folderId: string,
  recursive = true,
  pages?: number[],
  childId = ""
): VocabWord[] {
  const db = getDb();
  const ids = recursive ? getDescendantFolderIds(folderId) : [folderId];
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => "?").join(",");
  const { clause, params } = buildPageFilterSql(pages);
  return db
    .prepare(
      `SELECT * FROM ${wordsWithProgressSql()}
       WHERE folder_id IN (${placeholders})${clause}
       ORDER BY COALESCE(source_page, 999999) ASC, mastery_level ASC, created_at ASC`
    )
    .all(childId, ...ids, ...params) as unknown as VocabWord[];
}

export function getWeakWords(limit = 50, childId?: string): VocabWord[] {
  const db = getDb();
  if (childId) {
    const owners = contentOwnerIdsForChild(childId);
    const hidden = hiddenFolderExclusion(childId, "w.folder_id");
    return db
      .prepare(
        `SELECT w.* FROM ${wordsWithProgressSql()} w
         JOIN folders f ON w.folder_id = f.id
         WHERE f.child_id IN (${owners.map(() => "?").join(",")})${hidden.clause}
           AND (w.wrong_count > w.correct_count OR w.mastery_level < 3)
         ORDER BY (w.wrong_count - w.correct_count) DESC, w.mastery_level ASC, w.created_at ASC
         LIMIT ?`
      )
      .all(childId, ...owners, ...hidden.params, limit) as unknown as VocabWord[];
  }
  return db
    .prepare(
      `SELECT * FROM vocab_words
       WHERE wrong_count > correct_count OR mastery_level < 3
       ORDER BY (wrong_count - correct_count) DESC, mastery_level ASC, created_at ASC
       LIMIT ?`
    )
    .all(limit) as unknown as VocabWord[];
}

export function getCardsByFolder(
  folderId: string,
  recursive = true,
  pages?: number[],
  childId = ""
): StudyCard[] {
  const db = getDb();
  const ids = recursive ? getDescendantFolderIds(folderId) : [folderId];
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => "?").join(",");
  const { clause, params } = buildPageFilterSql(pages);
  return db
    .prepare(
      `SELECT * FROM ${cardsWithProgressSql()}
       WHERE folder_id IN (${placeholders})${clause}
       ORDER BY COALESCE(source_page, 999999) ASC, created_at ASC`
    )
    .all(childId, ...ids, ...params) as unknown as StudyCard[];
}

export function getQuestionsByFolder(
  folderId: string,
  recursive = true,
  pages?: number[]
): QuizQuestion[] {
  const db = getDb();
  const ids = recursive ? getDescendantFolderIds(folderId) : [folderId];
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => "?").join(",");
  const { clause, params } = buildPageFilterSql(pages);
  const rows = db
    .prepare(
      `SELECT * FROM questions
       WHERE folder_id IN (${placeholders})${clause}
       ORDER BY COALESCE(source_page, 999999) ASC, created_at ASC`
    )
    .all(...ids, ...params) as Array<{
    id: string;
    folder_id: string;
    question_type: QuestionType;
    prompt: string;
    options_json: string;
    correct_answer: string;
    explanation_ar: string;
    difficulty: number;
    source_page: number | null;
    created_at: string;
  }>;

  return rows.map((r) => {
    let options: string[] = [];
    try {
      const parsed = JSON.parse(r.options_json);
      if (Array.isArray(parsed)) options = parsed.map(String);
    } catch {
      options = [];
    }
    return {
      id: r.id,
      folder_id: r.folder_id,
      question_type: r.question_type,
      prompt: r.prompt,
      options,
      correct_answer: r.correct_answer,
      explanation_ar: r.explanation_ar,
      difficulty: r.difficulty,
      source_page: r.source_page ?? null,
      created_at: r.created_at,
    };
  });
}

export function getFolderPageBreakdown(
  folderId: string,
  recursive = true,
  childId = ""
): FolderPageSummary[] {
  const db = getDb();
  const ids = recursive ? getDescendantFolderIds(folderId) : [folderId];
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => "?").join(",");

  const pageMap = new Map<number | null, FolderPageSummary>();
  const ensureEntry = (page: number | null) => {
    let entry = pageMap.get(page);
    if (!entry) {
      entry = {
        page,
        words_count: 0,
        mastered_words_count: 0,
        cards_count: 0,
        questions_count: 0,
      };
      pageMap.set(page, entry);
    }
    return entry;
  };

  const wordRows = db
    .prepare(
      `SELECT source_page, COUNT(*) AS cnt,
              SUM(CASE WHEN mastery_level >= 3 THEN 1 ELSE 0 END) AS mastered
       FROM ${wordsWithProgressSql()}
       WHERE folder_id IN (${placeholders})
       GROUP BY source_page`
    )
    .all(childId, ...ids) as Array<{ source_page: number | null; cnt: number; mastered: number }>;

  for (const r of wordRows) {
    const entry = ensureEntry(r.source_page ?? null);
    entry.words_count += Number(r.cnt || 0);
    entry.mastered_words_count += Number(r.mastered || 0);
  }

  const cardRows = db
    .prepare(
      `SELECT source_page, COUNT(*) AS cnt
       FROM study_cards
       WHERE folder_id IN (${placeholders})
       GROUP BY source_page`
    )
    .all(...ids) as Array<{ source_page: number | null; cnt: number }>;

  for (const r of cardRows) {
    const entry = ensureEntry(r.source_page ?? null);
    entry.cards_count += Number(r.cnt || 0);
  }

  const qRows = db
    .prepare(
      `SELECT source_page, COUNT(*) AS cnt
       FROM questions
       WHERE folder_id IN (${placeholders})
       GROUP BY source_page`
    )
    .all(...ids) as Array<{ source_page: number | null; cnt: number }>;

  for (const r of qRows) {
    const entry = ensureEntry(r.source_page ?? null);
    entry.questions_count += Number(r.cnt || 0);
  }

  return Array.from(pageMap.values()).sort((a, b) => {
    if (a.page === null && b.page === null) return 0;
    if (a.page === null) return 1;
    if (b.page === null) return -1;
    return a.page - b.page;
  });
}

export function getSourcesByFolder(folderId: string): LessonSource[] {
  const db = getDb();
  return db
    .prepare("SELECT * FROM lesson_sources WHERE folder_id = ? ORDER BY created_at DESC")
    .all(folderId) as unknown as LessonSource[];
}

export function createFolder(input: {
  parent_id: string | null;
  child_id?: string;
  name: string;
  kind: FolderKind;
  subject_type: SubjectType;
  grade_level: string;
  color: string;
  icon: string;
  description: string;
  term?: Term;
}): Folder {
  const db = getDb();
  const id = `fld-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  // New content always goes to the shared library of the child's grade.
  let effectiveChildId = isLibraryOwnerId(input.child_id)
    ? String(input.child_id)
    : libraryIdForChild(resolveChildId(input.child_id)) || resolveChildId(input.child_id);
  if (input.parent_id) {
    const parentRow = db
      .prepare("SELECT child_id FROM folders WHERE id = ?")
      .get(input.parent_id) as { child_id: string } | undefined;
    if (parentRow?.child_id) {
      effectiveChildId = parentRow.child_id;
    }
  }

  const maxOrderRow = db
    .prepare(
      "SELECT COALESCE(MAX(sort_order), 0) AS m FROM folders WHERE child_id = ? AND parent_id IS ?"
    )
    .get(effectiveChildId, input.parent_id) as { m: number };

  const term: Term =
    isFoundationLibraryId(effectiveChildId) || input.kind === "grade"
      ? "general"
      : normalizeTerm(input.term);
  db.prepare(
    `INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at, term)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.parent_id,
    effectiveChildId,
    input.name.trim(),
    input.kind,
    input.subject_type,
    input.grade_level.trim(),
    input.color || "#2457A7",
    input.icon || "book",
    input.description.trim(),
    Number(maxOrderRow.m) + 1,
    now,
    term
  );
  invalidateFoldersCache();
  return db.prepare("SELECT * FROM folders WHERE id = ?").get(id) as unknown as Folder;
}

export function addVocabWords(
  folderId: string,
  items: Array<{
    word: string;
    meaning_ar: string;
    phonetic_ar?: string;
    syllables?: string;
    part_of_speech?: string;
    example_en?: string;
    example_ar?: string;
    emoji?: string;
    difficulty?: number;
    source_page?: number | null;
  }>,
  options?: { replaceSamePages?: boolean }
): VocabWord[] {
  const db = getDb();
  const now = new Date().toISOString();

  if (options?.replaceSamePages) {
    const pagesToClear = Array.from(
      new Set(
        items
          .map((it) => normalizePageValue(it.source_page))
          .filter((p): p is number => p !== null)
      )
    );
    if (pagesToClear.length > 0) {
      db.prepare(
        `DELETE FROM vocab_words WHERE folder_id = ? AND source_page IN (${pagesToClear
          .map(() => "?")
          .join(",")})`
      ).run(folderId, ...pagesToClear);
    }
  }

  const existingRows = db
    .prepare(
      "SELECT id, LOWER(word) AS w, source_page, phonetic_ar, example_en FROM vocab_words WHERE folder_id = ?"
    )
    .all(folderId) as Array<{
    id: string;
    w: string;
    source_page: number | null;
    phonetic_ar: string;
    example_en: string;
  }>;

  const byWordAndPage = new Map<
    string,
    { id: string; phonetic_ar: string; example_en: string }
  >();
  const nullPageByWord = new Map<string, string>();
  for (const r of existingRows) {
    byWordAndPage.set(`${r.w}::${r.source_page ?? -1}`, {
      id: r.id,
      phonetic_ar: r.phonetic_ar || "",
      example_en: r.example_en || "",
    });
    if (r.source_page === null && !nullPageByWord.has(r.w)) {
      nullPageByWord.set(r.w, r.id);
    }
  }

  const stmt = db.prepare(`
    INSERT INTO vocab_words (
      id, folder_id, word, meaning_ar, phonetic_ar, syllables, part_of_speech,
      example_en, example_ar, emoji, difficulty, mastery_level, correct_count, wrong_count, source_page, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)
  `);
  const updatePageStmt = db.prepare("UPDATE vocab_words SET source_page = ? WHERE id = ?");
  const enrichExistingStmt = db.prepare(
    `UPDATE vocab_words
     SET phonetic_ar = COALESCE(NULLIF(phonetic_ar, ''), ?),
         example_en = COALESCE(NULLIF(example_en, ''), ?),
         example_ar = COALESCE(NULLIF(example_ar, ''), ?),
         syllables = COALESCE(NULLIF(syllables, ''), ?)
     WHERE id = ?`
  );

  const created: VocabWord[] = [];
  for (const item of items) {
    const cleanWord = item.word?.trim();
    const cleanMeaning = item.meaning_ar?.trim();
    if (!cleanWord || !cleanMeaning) continue;

    const key = cleanWord.toLowerCase();
    const nextPage = normalizePageValue(item.source_page);
    const pageKey = `${key}::${nextPage ?? -1}`;

    const samePageExisting = byWordAndPage.get(pageKey);
    if (samePageExisting) {
      if (
        (!samePageExisting.phonetic_ar && item.phonetic_ar?.trim()) ||
        (!samePageExisting.example_en && item.example_en?.trim())
      ) {
        enrichExistingStmt.run(
          (item.phonetic_ar || "").trim(),
          (item.example_en || "").trim(),
          (item.example_ar || "").trim(),
          (item.syllables || "").trim(),
          samePageExisting.id
        );
      }
      continue;
    }

    const nullExistingId = nextPage !== null ? nullPageByWord.get(key) : undefined;
    if (nullExistingId) {
      updatePageStmt.run(nextPage, nullExistingId);
      nullPageByWord.delete(key);
      byWordAndPage.set(pageKey, {
        id: nullExistingId,
        phonetic_ar: (item.phonetic_ar || "").trim(),
        example_en: (item.example_en || "").trim(),
      });
      continue;
    }

    const id = `w-${crypto.randomUUID().slice(0, 10)}`;
    stmt.run(
      id,
      folderId,
      cleanWord,
      cleanMeaning,
      (item.phonetic_ar || "").trim(),
      (item.syllables || "").trim(),
      (item.part_of_speech || "").trim(),
      (item.example_en || "").trim(),
      (item.example_ar || "").trim(),
      (item.emoji || "📝").trim(),
      Math.min(3, Math.max(1, Number(item.difficulty || 1))),
      nextPage,
      now
    );
    byWordAndPage.set(pageKey, {
      id,
      phonetic_ar: (item.phonetic_ar || "").trim(),
      example_en: (item.example_en || "").trim(),
    });
    if (nextPage === null && !nullPageByWord.has(key)) {
      nullPageByWord.set(key, id);
    }
    const row = db.prepare("SELECT * FROM vocab_words WHERE id = ?").get(id) as unknown as VocabWord;
    created.push(row);
  }
  return created;
}

export function addStudyCards(
  folderId: string,
  items: Array<{ front: string; back: string; hint?: string; source_page?: number | null }>,
  options?: { replaceSamePages?: boolean }
): StudyCard[] {
  const db = getDb();
  const now = new Date().toISOString();

  if (options?.replaceSamePages) {
    const pagesToClear = Array.from(
      new Set(
        items
          .map((it) => normalizePageValue(it.source_page))
          .filter((p): p is number => p !== null)
      )
    );
    if (pagesToClear.length > 0) {
      db.prepare(
        `DELETE FROM study_cards WHERE folder_id = ? AND source_page IN (${pagesToClear
          .map(() => "?")
          .join(",")})`
      ).run(folderId, ...pagesToClear);
    }
  }

  const existingRows = db
    .prepare("SELECT id, LOWER(front) AS f, source_page FROM study_cards WHERE folder_id = ?")
    .all(folderId) as Array<{ id: string; f: string; source_page: number | null }>;
  const byFrontAndPage = new Map<string, string>();
  const nullPageByFront = new Map<string, string>();
  for (const r of existingRows) {
    byFrontAndPage.set(`${r.f}::${r.source_page ?? -1}`, r.id);
    if (r.source_page === null && !nullPageByFront.has(r.f)) {
      nullPageByFront.set(r.f, r.id);
    }
  }

  const stmt = db.prepare(
    `INSERT INTO study_cards (id, folder_id, front, back, hint, mastery_level, source_page, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
  );
  const updatePageStmt = db.prepare("UPDATE study_cards SET source_page = ? WHERE id = ?");

  const created: StudyCard[] = [];
  for (const item of items) {
    const cleanFront = item.front?.trim();
    const cleanBack = item.back?.trim();
    if (!cleanFront || !cleanBack) continue;

    const key = cleanFront.toLowerCase();
    const nextPage = normalizePageValue(item.source_page);
    const pageKey = `${key}::${nextPage ?? -1}`;

    if (byFrontAndPage.has(pageKey)) {
      continue;
    }

    const nullExistingId = nextPage !== null ? nullPageByFront.get(key) : undefined;
    if (nullExistingId) {
      updatePageStmt.run(nextPage, nullExistingId);
      nullPageByFront.delete(key);
      byFrontAndPage.set(pageKey, nullExistingId);
      continue;
    }

    const id = `c-${crypto.randomUUID().slice(0, 10)}`;
    stmt.run(
      id,
      folderId,
      cleanFront,
      cleanBack,
      (item.hint || "").trim(),
      nextPage,
      now
    );
    byFrontAndPage.set(pageKey, id);
    if (nextPage === null && !nullPageByFront.has(key)) {
      nullPageByFront.set(key, id);
    }
    created.push(db.prepare("SELECT * FROM study_cards WHERE id = ?").get(id) as unknown as StudyCard);
  }
  return created;
}

export function addQuestions(
  folderId: string,
  items: Array<{
    question_type: QuestionType;
    prompt: string;
    options?: string[];
    correct_answer: string;
    explanation_ar?: string;
    difficulty?: number;
    source_page?: number | null;
  }>
): QuizQuestion[] {
  const db = getDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(
    `INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, source_page, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const created: QuizQuestion[] = [];
  for (const item of items) {
    if (!item.prompt?.trim() || !item.correct_answer?.trim()) continue;
    const id = `q-${crypto.randomUUID().slice(0, 10)}`;
    const opts =
      item.question_type === "true_false"
        ? ["صح", "خطأ"]
        : Array.isArray(item.options)
          ? item.options.map((o) => String(o).trim()).filter(Boolean)
          : [];
    const sourcePage = normalizePageValue(item.source_page);
    stmt.run(
      id,
      folderId,
      item.question_type,
      item.prompt.trim(),
      JSON.stringify(opts),
      item.correct_answer.trim(),
      (item.explanation_ar || "").trim(),
      Math.min(3, Math.max(1, Number(item.difficulty || 1))),
      sourcePage,
      now
    );
    created.push({
      id,
      folder_id: folderId,
      question_type: item.question_type,
      prompt: item.prompt.trim(),
      options: opts,
      correct_answer: item.correct_answer.trim(),
      explanation_ar: (item.explanation_ar || "").trim(),
      difficulty: Math.min(3, Math.max(1, Number(item.difficulty || 1))),
      source_page: sourcePage,
      created_at: now,
    });
  }
  return created;
}

export function addLessonSource(
  folderId: string,
  sourceName: string,
  sourceType: SourceType,
  summaryText: string,
  uploadedBy = "parent",
  sourceUrl = ""
): LessonSource {
  const db = getDb();
  const id = `src-${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const uploader = (uploadedBy || "parent").trim() || "parent";
  db.prepare(
    `INSERT INTO lesson_sources (id, folder_id, source_name, source_type, summary_text, uploaded_by, source_url, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, folderId, sourceName.trim(), sourceType, summaryText.trim(), uploader, sourceUrl, now);
  return db.prepare("SELECT * FROM lesson_sources WHERE id = ?").get(id) as unknown as LessonSource;
}

export function getLessonSourceById(id: string): LessonSource | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM lesson_sources WHERE id = ?").get(id) as unknown as LessonSource | undefined;
  return row || null;
}

export function updateLessonSource(
  id: string,
  input: { source_name?: string; summary_text?: string }
): LessonSource | null {
  const db = getDb();
  const existing = getLessonSourceById(id);
  if (!existing) return null;
  const name =
    typeof input.source_name === "string" && input.source_name.trim()
      ? input.source_name.trim()
      : existing.source_name;
  const summary =
    typeof input.summary_text === "string" && input.summary_text.trim()
      ? input.summary_text.trim()
      : existing.summary_text;
  db.prepare("UPDATE lesson_sources SET source_name = ?, summary_text = ? WHERE id = ?").run(name, summary, id);
  return getLessonSourceById(id);
}

export function deleteLessonSource(id: string): boolean {
  const db = getDb();
  const result = db.prepare("DELETE FROM lesson_sources WHERE id = ?").run(id);
  return result.changes > 0;
}

/**
 * Leitner-style spaced repetition (boxes 0-5 stored in mastery_level), on the
 * unified 1/3/7/14/30/60-day ladder (see spaced-repetition.ts).
 * - Correct on a due (or never-reviewed) word: move up one box; next review
 *   after 3 days, then a week, 14, 30, 60.
 * - Correct on a word that is not due yet: counted, but no promotion
 *   (cramming doesn't skip boxes) — except in a deliberate focus review,
 *   where the parent picked the weak words on purpose.
 * - Wrong: drop two boxes (one if it wasn't due) and bring it back tomorrow.
 */

export function recordWordProgress(
  wordId: string,
  correct: boolean,
  mode = "",
  childId = ""
): VocabWord | null {
  const db = getDb();
  if (!childId) {
    const owner = getWordOwnerChildId(wordId);
    childId = owner && !isLibraryOwnerId(owner) ? owner : "";
  }
  if (!childId) return null;
  const current = db.prepare(`SELECT * FROM ${wordsWithProgressSql()} WHERE id = ?`).get(childId, wordId) as unknown as
    | VocabWord
    | undefined;
  if (!current) return null;

  const nowMs = Date.now();
  const isDue = !current.next_review_at || new Date(current.next_review_at).getTime() <= nowMs;
  const scheduled = scheduleWord(current.mastery_level, correct, isDue, mode === "focus-review");
  const nextMastery = scheduled.mastery;
  const nextReview =
    scheduled.intervalDays === null
      ? current.next_review_at || new Date(nowMs).toISOString()
      : new Date(nowMs + scheduled.intervalDays * DAY_MS).toISOString();

  const childRow = { child_id: childId };
  {
    db.prepare(
      `INSERT INTO word_attempts (child_id, word_id, correct, mode, mastery_before, mastery_after, day, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      childRow.child_id,
      wordId,
      correct ? 1 : 0,
      String(mode || "").slice(0, 30),
      current.mastery_level,
      nextMastery,
      dayKey(nowMs),
      new Date(nowMs).toISOString()
    );
  }

  db.prepare(
    `INSERT INTO word_progress (child_id, word_id, mastery_level, correct_count, wrong_count, next_review_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(child_id, word_id) DO UPDATE SET
       mastery_level = excluded.mastery_level,
       correct_count = word_progress.correct_count + excluded.correct_count,
       wrong_count = word_progress.wrong_count + excluded.wrong_count,
       next_review_at = excluded.next_review_at,
       updated_at = excluded.updated_at`
  ).run(childId, wordId, nextMastery, correct ? 1 : 0, correct ? 0 : 1, nextReview, new Date(nowMs).toISOString());

  return db.prepare(`SELECT * FROM ${wordsWithProgressSql()} WHERE id = ?`).get(childId, wordId) as unknown as VocabWord;
}

export function recordPracticeSession(input: {
  folder_id: string | null;
  child_id?: string;
  mode: string;
  score: number;
  total: number;
  stars_earned: number;
  duration_sec: number;
}): PracticeSession {
  const db = getDb();
  const id = `ses-${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();

  let effectiveChildId = resolveChildId(input.child_id);
  if (input.folder_id && !input.child_id) {
    const fRow = db
      .prepare("SELECT child_id FROM folders WHERE id = ?")
      .get(input.folder_id) as { child_id: string } | undefined;
    if (fRow?.child_id && !isLibraryOwnerId(fRow.child_id)) {
      effectiveChildId = fRow.child_id;
    }
  }

  db.prepare(
    `INSERT INTO practice_sessions (id, folder_id, child_id, mode, score, total, stars_earned, duration_sec, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.folder_id || null,
    effectiveChildId,
    input.mode,
    input.score,
    input.total,
    input.stars_earned,
    input.duration_sec,
    now
  );
  return db
    .prepare("SELECT * FROM practice_sessions WHERE id = ?")
    .get(id) as unknown as PracticeSession;
}

function countChildLectures(childId: string | null): number {
  if (!childId) return 0;
  try {
    const row = getDb()
      .prepare("SELECT COUNT(*) AS n FROM audio_lectures WHERE child_id = ?")
      .get(childId) as { n: number } | undefined;
    return Number(row?.n || 0);
  } catch {
    return 0; // table not created yet
  }
}

export function getDashboardStats(childId?: string) {
  const db = getDb();
  const resolvedChildId = childId ? resolveChildId(childId) : null;

  const starsRow = (
    resolvedChildId
      ? db
          .prepare(
            "SELECT COALESCE(SUM(stars_earned), 0) AS total_stars FROM practice_sessions WHERE child_id = ?"
          )
          .get(resolvedChildId)
      : db
          .prepare("SELECT COALESCE(SUM(stars_earned), 0) AS total_stars FROM practice_sessions")
          .get()
  ) as { total_stars: number };

  const wordsAgg = (
    resolvedChildId
      ? db
          .prepare(
            `SELECT COUNT(*) AS total_words,
                    SUM(CASE WHEN w.mastery_level >= 3 THEN 1 ELSE 0 END) AS mastered_words,
                    SUM(CASE WHEN w.wrong_count > w.correct_count OR w.mastery_level < 2 THEN 1 ELSE 0 END) AS weak_words
             FROM ${wordsWithProgressSql()} w
             JOIN folders f ON w.folder_id = f.id
             WHERE f.child_id IN (?, ?)`
          )
          .get(resolvedChildId, resolvedChildId, libraryIdForChild(resolvedChildId) || resolvedChildId)
      : db
          .prepare(
            `SELECT COUNT(*) AS total_words,
                    SUM(CASE WHEN mastery_level >= 3 THEN 1 ELSE 0 END) AS mastered_words,
                    SUM(CASE WHEN wrong_count > correct_count OR mastery_level < 2 THEN 1 ELSE 0 END) AS weak_words
             FROM vocab_words`
          )
          .get()
  ) as { total_words: number; mastered_words: number; weak_words: number };

  const sessionsCountRow = (
    resolvedChildId
      ? db
          .prepare("SELECT COUNT(*) AS total_sessions FROM practice_sessions WHERE child_id = ?")
          .get(resolvedChildId)
      : db.prepare("SELECT COUNT(*) AS total_sessions FROM practice_sessions").get()
  ) as { total_sessions: number };

  const recentSessions = (
    resolvedChildId
      ? db
          .prepare(
            `SELECT ps.*, f.name AS folder_name, f.subject_type AS subject_type
             FROM practice_sessions ps
             LEFT JOIN folders f ON ps.folder_id = f.id
             WHERE ps.child_id = ?
             ORDER BY ps.created_at DESC
             LIMIT 20`
          )
          .all(resolvedChildId)
      : db
          .prepare(
            `SELECT ps.*, f.name AS folder_name, f.subject_type AS subject_type
             FROM practice_sessions ps
             LEFT JOIN folders f ON ps.folder_id = f.id
             ORDER BY ps.created_at DESC
             LIMIT 20`
          )
          .all()
  ) as unknown as PracticeSession[];

  // Consecutive active days (Riyadh calendar) ending today or yesterday
  const streakDays = resolvedChildId ? computeStreak(resolvedChildId).current : 0;

  const subjectAccuracy = (
    resolvedChildId
      ? db
          .prepare(
            `SELECT COALESCE(f.subject_type, 'other') AS subject_type,
                    SUM(ps.score) AS total_score,
                    SUM(ps.total) AS total_possible,
                    COUNT(*) AS sessions_count
             FROM practice_sessions ps
             LEFT JOIN folders f ON ps.folder_id = f.id
             WHERE ps.total > 0 AND ps.child_id = ?
             GROUP BY COALESCE(f.subject_type, 'other')`
          )
          .all(resolvedChildId)
      : db
          .prepare(
            `SELECT COALESCE(f.subject_type, 'other') AS subject_type,
                    SUM(ps.score) AS total_score,
                    SUM(ps.total) AS total_possible,
                    COUNT(*) AS sessions_count
             FROM practice_sessions ps
             LEFT JOIN folders f ON ps.folder_id = f.id
             WHERE ps.total > 0
             GROUP BY COALESCE(f.subject_type, 'other')`
          )
          .all()
  ) as Array<{
    subject_type: SubjectType;
    total_score: number;
    total_possible: number;
    sessions_count: number;
  }>;

  return {
    totalStars: Number(starsRow.total_stars || 0),
    totalWords: Number(wordsAgg.total_words || 0),
    masteredWords: Number(wordsAgg.mastered_words || 0),
    weakWordsCount: Number(wordsAgg.weak_words || 0),
    lecturesCount: countChildLectures(resolvedChildId),
    totalSessions: Number(sessionsCountRow.total_sessions || 0),
    streakDays,
    recentSessions,
    subjectAccuracy,
  };
}

export interface SearchWordHit extends VocabWord {
  folder_name: string;
  parent_folder_name: string | null;
  subject_type: SubjectType;
}

export interface SearchCardHit extends StudyCard {
  folder_name: string;
  parent_folder_name: string | null;
  subject_type: SubjectType;
}

export function searchStudyContent(
  query: string,
  childId?: string,
  limit = 30
): { words: SearchWordHit[]; cards: SearchCardHit[] } {
  const q = query.trim();
  if (!q) return { words: [], cards: [] };

  const db = getDb();
  const resolvedChildId = childId ? resolveChildId(childId) : null;
  const lower = q.toLowerCase();
  const likeAny = `%${q}%`;
  const likeLowerAny = `%${lower}%`;
  const likeLowerPrefix = `${lower}%`;
  const numPage = /^\d+$/.test(q) ? Number(q) : null;

  const owners = resolvedChildId ? contentOwnerIdsForChild(resolvedChildId) : [];
  const childFilter = resolvedChildId
    ? `f.child_id IN (${owners.map(() => "?").join(",")}) AND `
    : "";
  const childParams = owners;
  // Unchecked books («اختيار كتبي») never surface in search, units included.
  const hidden = hiddenFolderExclusion(resolvedChildId, "f.id");
  const hiddenFilter = hidden.clause ? `${hidden.clause.slice(5)} AND ` : "";
  const pageCondWord = numPage !== null ? " OR w.source_page = ?" : "";
  const pageCondCard = numPage !== null ? " OR c.source_page = ?" : "";
  const pageParams = numPage !== null ? [numPage] : [];

  // FTS5 trigram substring search when available (q >= 3 chars); the LIKE
  // scan below stays as the fallback for short queries / no FTS5.
  const useFts = q.length >= 3 && globalThis.__rafeeqSearchFtsReady === true;
  const ftsPhrase = `"${q.replace(/"/g, '""')}"`;
  const wordCond = useFts
    ? `w.id IN (SELECT vw2.id FROM vocab_words vw2 JOIN search_words_fts ON search_words_fts.rowid = vw2.rowid WHERE search_words_fts MATCH ?)`
    : `(LOWER(w.word) LIKE ? OR w.meaning_ar LIKE ? OR w.phonetic_ar LIKE ?)`;
  const cardCond = useFts
    ? `c.id IN (SELECT sc2.id FROM study_cards sc2 JOIN search_cards_fts ON search_cards_fts.rowid = sc2.rowid WHERE search_cards_fts MATCH ?)`
    : `(c.front LIKE ? OR c.back LIKE ?)`;
  const wordCondParams = useFts ? [ftsPhrase] : [likeLowerAny, likeAny, likeAny];
  const cardCondParams = useFts ? [ftsPhrase] : [likeAny, likeAny];

  const words = db
    .prepare(
      `SELECT w.*,
              f.name AS folder_name,
              pf.name AS parent_folder_name,
              f.subject_type AS subject_type
       FROM ${wordsWithProgressSql()} w
       JOIN folders f ON w.folder_id = f.id
       LEFT JOIN folders pf ON f.parent_id = pf.id
       WHERE ${childFilter}${hiddenFilter}(${wordCond}${pageCondWord})
       ORDER BY
         CASE
           WHEN LOWER(w.word) = ? THEN 0
           WHEN LOWER(w.word) LIKE ? THEN 1
           WHEN w.meaning_ar LIKE ? THEN 2
           ELSE 3
         END,
         COALESCE(w.source_page, 999999) ASC,
         w.word ASC
       LIMIT ?`
    )
    .all(
      resolvedChildId || "",
      ...childParams,
      ...hidden.params,
      ...wordCondParams,
      ...pageParams,
      lower,
      likeLowerPrefix,
      `${q}%`,
      limit
    ) as unknown as SearchWordHit[];

  const cards = db
    .prepare(
      `SELECT c.*,
              f.name AS folder_name,
              pf.name AS parent_folder_name,
              f.subject_type AS subject_type
       FROM ${cardsWithProgressSql()} c
       JOIN folders f ON c.folder_id = f.id
       LEFT JOIN folders pf ON f.parent_id = pf.id
       WHERE ${childFilter}${hiddenFilter}(${cardCond}${pageCondCard})
       ORDER BY COALESCE(c.source_page, 999999) ASC, c.created_at DESC
       LIMIT ?`
    )
    .all(
      resolvedChildId || "",
      ...childParams,
      ...hidden.params,
      ...cardCondParams,
      ...pageParams,
      Math.min(15, limit)
    ) as unknown as SearchCardHit[];

  return { words, cards };
}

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

export function getParentSessionVersion(parentId: string): number {
  const db = getDb();
  const row = db.prepare("SELECT session_version FROM parents WHERE id = ?").get(parentId) as
    | { session_version?: number }
    | undefined;
  return Number(row?.session_version || 0);
}

export function bumpParentSessionVersion(parentId: string): number {
  const db = getDb();
  db.prepare("UPDATE parents SET session_version = session_version + 1 WHERE id = ?").run(parentId);
  return getParentSessionVersion(parentId);
}

function riyadhDay(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());
}

export function getAiUsageToday(parentId: string): number {
  const db = getDb();
  const row = db
    .prepare("SELECT count FROM ai_usage WHERE parent_id = ? AND day = ?")
    .get(parentId, riyadhDay()) as { count: number } | undefined;
  return Number(row?.count || 0);
}

/** Atomically reserve one AI call for today. Returns false when the daily cap is reached. */
export function consumeAiCall(parentId: string, dailyLimit: number): { ok: boolean; used: number } {
  const db = getDb();
  const day = riyadhDay();
  const used = getAiUsageToday(parentId);
  if (used >= dailyLimit) return { ok: false, used };
  db.prepare(
    `INSERT INTO ai_usage (parent_id, day, count) VALUES (?, ?, 1)
     ON CONFLICT(parent_id, day) DO UPDATE SET count = count + 1`
  ).run(parentId, day);
  db.prepare("DELETE FROM ai_usage WHERE day < ?").run(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(
      new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    )
  );
  return { ok: true, used: used + 1 };
}

/** Words due for review today (Leitner schedule) plus a few never-reviewed words. */
export function getDueWords(childId: string, limit = 20, newLimit = 5): VocabWord[] {
  const db = getDb();
  const hidden = hiddenFolderExclusion(childId, "w.folder_id");
  const due = db
    .prepare(
      `SELECT w.* FROM ${wordsWithProgressSql()} w
       JOIN folders f ON w.folder_id = f.id
       WHERE f.child_id IN (?, ?) AND w.next_review_at IS NOT NULL AND w.next_review_at <= ?${hidden.clause}
       ORDER BY w.next_review_at ASC, w.mastery_level ASC
       LIMIT ?`
    )
    .all(childId, childId, libraryIdForChild(childId) || childId, endOfTodayIso(), ...hidden.params, limit) as unknown as VocabWord[];
  const room = Math.min(newLimit, Math.max(0, limit - due.length));
  if (room === 0) return due;
  const fresh = db
    .prepare(
      `SELECT w.* FROM ${wordsWithProgressSql()} w
       JOIN folders f ON w.folder_id = f.id
       WHERE f.child_id IN (?, ?) AND w.next_review_at IS NULL${hidden.clause}
       ORDER BY w.created_at ASC
       LIMIT ?`
    )
    .all(childId, childId, libraryIdForChild(childId) || childId, ...hidden.params, room) as unknown as VocabWord[];
  return [...due, ...fresh];
}

export function getReviewSummary(childId: string) {
  const db = getDb();
  const hidden = hiddenFolderExclusion(childId, "w.folder_id");
  const dueRow = db
    .prepare(
      `SELECT COUNT(*) AS n FROM ${wordsWithProgressSql()} w
       JOIN folders f ON w.folder_id = f.id
       WHERE f.child_id IN (?, ?) AND w.next_review_at IS NOT NULL AND w.next_review_at <= ?${hidden.clause}`
    )
    .get(childId, childId, libraryIdForChild(childId) || childId, endOfTodayIso(), ...hidden.params) as { n: number };
  const newRow = db
    .prepare(
      `SELECT COUNT(*) AS n FROM ${wordsWithProgressSql()} w
       JOIN folders f ON w.folder_id = f.id
       WHERE f.child_id IN (?, ?) AND w.next_review_at IS NULL
         ${hidden.clause}`
    )
    .get(childId, childId, libraryIdForChild(childId) || childId, ...hidden.params) as { n: number };
  const todayRow = db
    .prepare(
      `SELECT COUNT(DISTINCT word_id) AS words, COALESCE(SUM(correct), 0) AS correct, COUNT(*) AS attempts
       FROM word_attempts WHERE child_id = ? AND day = ?`
    )
    .get(childId, dayKey()) as { words: number; correct: number; attempts: number };
  return {
    dueCount: Number(dueRow.n || 0),
    newCount: Number(newRow.n || 0),
    reviewedToday: Number(todayRow.words || 0),
    attemptsToday: Number(todayRow.attempts || 0),
    correctToday: Number(todayRow.correct || 0),
  };
}

/** Words the child got wrong most often in the last N days (from logged attempts). */
export function getRecentMistakes(childId: string, days = 14, limit = 15) {
  const db = getDb();
  return db
    .prepare(
      `SELECT w.*, SUM(CASE WHEN a.correct = 0 THEN 1 ELSE 0 END) AS recent_wrong, COUNT(*) AS recent_attempts
       FROM word_attempts a
       JOIN ${wordsWithProgressSql()} w ON w.id = a.word_id
       WHERE a.child_id = ? AND a.day >= ?
       GROUP BY w.id
       HAVING recent_wrong > 0
       ORDER BY recent_wrong DESC, recent_attempts DESC
       LIMIT ?`
    )
    .all(childId, childId, dayKeyFromOffset(days), limit) as unknown as Array<
    VocabWord & { recent_wrong: number; recent_attempts: number }
  >;
}

function dayKeyFromOffset(days: number): string {
  return dayKey(Date.now() - days * 24 * 60 * 60 * 1000);
}

/** Distinct active days (Riyadh calendar) for a child, newest first. */
export function getActivityDays(childId: string, maxDays = 400): string[] {
  const db = getDb();
  const days = new Set<string>();
  const xpDays = db
    .prepare("SELECT DISTINCT day FROM xp_events WHERE child_id = ? ORDER BY day DESC LIMIT ?")
    .all(childId, maxDays) as Array<{ day: string }>;
  for (const r of xpDays) days.add(r.day);
  const attemptDays = db
    .prepare("SELECT DISTINCT day FROM word_attempts WHERE child_id = ? ORDER BY day DESC LIMIT ?")
    .all(childId, maxDays) as Array<{ day: string }>;
  for (const r of attemptDays) days.add(r.day);
  // Sessions recorded before XP tracking existed only have a UTC timestamp.
  const sessionRows = db
    .prepare("SELECT created_at FROM practice_sessions WHERE child_id = ? ORDER BY created_at DESC LIMIT 2000")
    .all(childId) as Array<{ created_at: string }>;
  for (const r of sessionRows) {
    const t = Date.parse(r.created_at);
    if (Number.isFinite(t)) days.add(dayKey(t));
  }
  return Array.from(days).sort().reverse();
}

/** Current streak (alive if the child was active today or yesterday) and the best streak. */
export function computeStreak(childId: string): { current: number; best: number; activeToday: boolean } {
  const days = getActivityDays(childId);
  if (days.length === 0) return { current: 0, best: 0, activeToday: false };
  const set = new Set(days);
  const prevDay = (d: string) => {
    const t = Date.parse(`${d}T12:00:00+03:00`) - 24 * 60 * 60 * 1000;
    return dayKey(t);
  };
  const today = dayKey();
  const activeToday = set.has(today);
  let cursor: string | null = activeToday ? today : set.has(prevDay(today)) ? prevDay(today) : null;
  let current = 0;
  while (cursor && set.has(cursor)) {
    current += 1;
    cursor = prevDay(cursor);
  }
  let best = 0;
  let run = 0;
  let last = "";
  for (const d of [...days].reverse()) {
    run = last && prevDay(d) === last ? run + 1 : 1;
    best = Math.max(best, run);
    last = d;
  }
  return { current, best: Math.max(best, current), activeToday };
}

export function getWordText(wordId: string): string | null {
  const row = getDb().prepare("SELECT word FROM vocab_words WHERE id = ?").get(wordId) as
    | { word: string }
    | undefined;
  return row?.word ?? null;
}


// ---------- Lesson explanatory summaries (ملخص الدرس) ----------

export interface LessonSummaryRecord {
  folder_id: string;
  content: LessonSummaryContent;
  model: string;
  generated_by: string;
  created_at: string;
  updated_at: string;
}

export function getLessonSummary(folderId: string): LessonSummaryRecord | null {
  const row = getDb()
    .prepare("SELECT * FROM lesson_summaries WHERE folder_id = ?")
    .get(folderId) as
    | { folder_id: string; content_json: string; model: string; generated_by: string; created_at: string; updated_at: string }
    | undefined;
  if (!row) return null;
  try {
    return {
      folder_id: row.folder_id,
      content: JSON.parse(row.content_json) as LessonSummaryContent,
      model: row.model,
      generated_by: row.generated_by,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  } catch {
    return null;
  }
}

export function saveLessonSummary(input: {
  folderId: string;
  content: LessonSummaryContent;
  model: string;
  sourceChars: number;
  generatedBy: string;
}) {
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO lesson_summaries (folder_id, content_json, model, source_chars, generated_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(folder_id) DO UPDATE SET
         content_json = excluded.content_json,
         model = excluded.model,
         source_chars = excluded.source_chars,
         generated_by = excluded.generated_by,
         updated_at = excluded.updated_at`
    )
    .run(input.folderId, JSON.stringify(input.content), input.model, input.sourceChars, input.generatedBy, now, now);
  // A new or changed summary gets its spoken (free Edge TTS) version in the background.
  void import("./summary-audio")
    .then((m) => m.queueSummaryAudio(input.folderId))
    .catch(() => {});
}

export function deleteLessonSummary(folderId: string) {
  getDb().prepare("DELETE FROM lesson_summaries WHERE folder_id = ?").run(folderId);
}
