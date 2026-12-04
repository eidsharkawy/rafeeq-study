/**
 * One-time (idempotent) migration to the shared per-grade library.
 *
 *   node --experimental-strip-types scripts/migrate-shared-library.ts --db data/rafeeq.db [--dry]
 *
 * 1. Canonical grade labels on children (dropdown values).
 * 2. Per-row progress (vocab_words / study_cards mastery) -> word_progress / card_progress of the owning child,
 *    then the content rows are reset so progress lives only per child.
 * 3. Every child's folder tree moves to the library of their grade ("lib:m2"). When several children of the
 *    same grade have copies (Hazem + Reem), the richest copy survives and the others are merged into it by
 *    folder path; duplicate items are removed and every reference (progress, attempts, xp, sessions,
 *    summaries, quarantine, lectures) is remapped to the surviving item, keeping the best progress.
 * Re-running is a no-op. Prints only ids and counts.
 */
import { DatabaseSync } from "node:sqlite";
import { canonicalGradeValue, gradeLibraryId } from "../src/lib/grades.ts";

const argv = process.argv.slice(2);
const arg = (k: string) => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const DB_PATH = arg("db") || "data/rafeeq.db";
const DRY = argv.includes("--dry");

const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 15000;");

const DDL = `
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
`;

type Row = Record<string, unknown>;
const all = (sql: string, ...p: unknown[]) => db.prepare(sql).all(...(p as never[])) as Row[];
const get = (sql: string, ...p: unknown[]) => db.prepare(sql).get(...(p as never[])) as Row | undefined;
const run = (sql: string, ...p: unknown[]) => Number(db.prepare(sql).run(...(p as never[])).changes || 0);
const tableExists = (t: string) => Boolean(get("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", t));
const hasCol = (t: string, c: string) =>
  tableExists(t) && (all(`PRAGMA table_info(${t})`) as Array<{ name: string }>).some((r) => r.name === c);

function norm(s: unknown): string {
  return String(s ?? "")
    .replace(/\[ص\s*\d+\]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

const now = new Date().toISOString();
const stats: Record<string, number> = {};
const bump = (k: string, n = 1) => (stats[k] = (stats[k] || 0) + n);

db.exec(DDL);
db.exec("BEGIN IMMEDIATE");
try {
  // ---------------------------------------------------------------- 1. canonical grades
  for (const c of all("SELECT id, grade_level FROM children")) {
    const canon = canonicalGradeValue(String(c.grade_level || ""));
    if (canon && canon !== c.grade_level) bump("grades_canonicalized", run("UPDATE children SET grade_level = ? WHERE id = ?", canon, c.id));
  }
  const kids = all("SELECT id, grade_level FROM children") as Array<{ id: string; grade_level: string }>;
  const kidIds = new Set(kids.map((k) => k.id));
  const libOf = new Map(kids.map((k) => [k.id, gradeLibraryId(k.grade_level)]));

  // ---------------------------------------------------------------- 2. progress -> per child tables
  bump(
    "word_progress_copied",
    run(
      `INSERT OR IGNORE INTO word_progress (child_id, word_id, mastery_level, correct_count, wrong_count, next_review_at, updated_at)
       SELECT f.child_id, w.id, w.mastery_level, w.correct_count, w.wrong_count, w.next_review_at, ?
       FROM vocab_words w JOIN folders f ON f.id = w.folder_id
       WHERE f.child_id NOT LIKE 'lib:%'
         AND (w.mastery_level > 0 OR w.correct_count > 0 OR w.wrong_count > 0 OR w.next_review_at IS NOT NULL)`,
      now
    )
  );
  bump(
    "word_rows_reset",
    run(
      `UPDATE vocab_words SET mastery_level = 0, correct_count = 0, wrong_count = 0, next_review_at = NULL
       WHERE (mastery_level > 0 OR correct_count > 0 OR wrong_count > 0 OR next_review_at IS NOT NULL)
         AND id IN (SELECT word_id FROM word_progress)`
    )
  );
  bump(
    "card_progress_copied",
    run(
      `INSERT OR IGNORE INTO card_progress (child_id, card_id, mastery_level, updated_at)
       SELECT f.child_id, c.id, c.mastery_level, ?
       FROM study_cards c JOIN folders f ON f.id = c.folder_id
       WHERE f.child_id NOT LIKE 'lib:%' AND c.mastery_level > 0`,
      now
    )
  );
  bump(
    "card_rows_reset",
    run("UPDATE study_cards SET mastery_level = 0 WHERE mastery_level > 0 AND id IN (SELECT card_id FROM card_progress)")
  );

  // ---------------------------------------------------------------- 3. trees -> libraries
  const ITEM_TABLES: Array<{ t: string; key: (r: Row) => string }> = [
    { t: "vocab_words", key: (r) => norm(r.word) },
    { t: "study_cards", key: (r) => norm(r.front) },
    { t: "questions", key: (r) => norm(r.prompt) },
    { t: "lesson_sources", key: (r) => `${norm(r.source_name)}|${norm(r.summary_text).slice(0, 300)}` },
    { t: "lesson_media", key: (r) => `${r.media_type}|${norm(r.title)}` },
  ];
  if (tableExists("youtube_imports")) ITEM_TABLES.push({ t: "youtube_imports", key: (r) => String(r.video_id) });

  const bestOf = (a: Row | undefined, b: Row) => {
    if (!a) return b;
    const sa = [Number(a.mastery_level || 0), Number(a.correct_count || 0)];
    const sb = [Number(b.mastery_level || 0), Number(b.correct_count || 0)];
    return sb[0] > sa[0] || (sb[0] === sa[0] && sb[1] > sa[1]) ? b : a;
  };

  function remapItem(t: string, from: string, to: string) {
    if (t === "vocab_words") {
      for (const p of all("SELECT * FROM word_progress WHERE word_id = ?", from)) {
        const existing = get("SELECT * FROM word_progress WHERE child_id = ? AND word_id = ?", p.child_id, to);
        const keep = bestOf(existing, p);
        run("DELETE FROM word_progress WHERE child_id = ? AND word_id IN (?, ?)", p.child_id, from, to);
        run(
          `INSERT INTO word_progress (child_id, word_id, mastery_level, correct_count, wrong_count, next_review_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          p.child_id, to, keep.mastery_level, keep.correct_count, keep.wrong_count, keep.next_review_at ?? null, now
        );
        bump("progress_rows_remapped");
      }
      bump("attempts_remapped", run("UPDATE word_attempts SET word_id = ? WHERE word_id = ?", to, from));
      bump("xp_refs_remapped", run("UPDATE xp_events SET ref = ? WHERE kind = 'word' AND ref = ?", to, from));
    } else if (t === "study_cards") {
      for (const p of all("SELECT * FROM card_progress WHERE card_id = ?", from)) {
        const existing = get("SELECT * FROM card_progress WHERE child_id = ? AND card_id = ?", p.child_id, to);
        const keep = bestOf(existing, p);
        run("DELETE FROM card_progress WHERE child_id = ? AND card_id IN (?, ?)", p.child_id, from, to);
        run("INSERT INTO card_progress (child_id, card_id, mastery_level, updated_at) VALUES (?, ?, ?, ?)", p.child_id, to, keep.mastery_level, now);
        bump("progress_rows_remapped");
      }
    } else if (t === "lesson_sources") {
      if (hasCol("youtube_imports", "source_id")) run("UPDATE youtube_imports SET source_id = ? WHERE source_id = ?", to, from);
      if (hasCol("audio_lectures", "source_id")) run("UPDATE audio_lectures SET source_id = ? WHERE source_id = ?", to, from);
    } else if (t === "lesson_media") {
      if (tableExists("audio_lectures")) run("UPDATE audio_lectures SET media_id = ? WHERE media_id = ?", to, from);
    }
    if (tableExists("verify_queue")) {
      const vt = t;
      if (get("SELECT 1 FROM verify_queue WHERE item_type = ? AND item_id = ?", vt, to)) run("DELETE FROM verify_queue WHERE item_type = ? AND item_id = ?", vt, from);
      else run("UPDATE verify_queue SET item_id = ? WHERE item_type = ? AND item_id = ?", to, vt, from);
    }
  }

  function remapFolderRefs(from: string, to: string) {
    bump("sessions_remapped", run("UPDATE practice_sessions SET folder_id = ? WHERE folder_id = ?", to, from));
    if (tableExists("audio_lectures")) run("UPDATE audio_lectures SET folder_id = ? WHERE folder_id = ?", to, from);
    if (tableExists("content_quarantine")) run("UPDATE content_quarantine SET folder_id = ? WHERE folder_id = ?", to, from);
    if (tableExists("verify_log")) {
      run("UPDATE verify_log SET from_folder = ? WHERE from_folder = ?", to, from);
      run("UPDATE verify_log SET to_folder = ? WHERE to_folder = ?", to, from);
    }
    run("UPDATE OR IGNORE child_hidden_folders SET folder_id = ? WHERE folder_id = ?", to, from);
    if (tableExists("lesson_summaries")) {
      const has = get("SELECT 1 FROM lesson_summaries WHERE folder_id = ?", to);
      if (has) bump("summaries_duplicates_removed", run("DELETE FROM lesson_summaries WHERE folder_id = ?", from));
      else bump("summaries_moved", run("UPDATE lesson_summaries SET folder_id = ? WHERE folder_id = ?", to, from));
    }
  }

  function mergeFolderContents(src: string, dst: string) {
    for (const { t, key } of ITEM_TABLES) {
      if (!tableExists(t)) continue;
      const dstKeys = new Map<string, string>();
      for (const r of all(`SELECT * FROM ${t} WHERE folder_id = ?`, dst)) {
        const k = key(r);
        if (!dstKeys.has(k)) dstKeys.set(k, String(r.id));
      }
      for (const r of all(`SELECT * FROM ${t} WHERE folder_id = ?`, src)) {
        const k = key(r);
        const twin = dstKeys.get(k);
        if (twin) {
          if (t === "vocab_words") {
            // Keep the survivor's text, but fill fields it left empty from the copy being removed.
            for (const c of ["example_en", "example_ar", "phonetic_ar", "syllables", "part_of_speech"]) {
              if (String(r[c] || "").trim()) bump("word_fields_filled", run(`UPDATE vocab_words SET ${c} = ? WHERE id = ? AND TRIM(${c}) = ''`, r[c], twin));
            }
          }
          remapItem(t, String(r.id), twin);
          run(`DELETE FROM ${t} WHERE id = ?`, r.id);
          bump(`dup_${t}_removed`);
        } else {
          run(`UPDATE ${t} SET folder_id = ? WHERE id = ?`, dst, r.id);
          dstKeys.set(k, String(r.id));
          bump(`unique_${t}_moved`);
        }
      }
    }
    remapFolderRefs(src, dst);
  }

  const folderPath = (f: Row, byId: Map<string, Row>) => {
    const parts: string[] = [];
    let c: Row | undefined = f;
    const seen = new Set<string>();
    while (c && !seen.has(String(c.id))) {
      seen.add(String(c.id));
      parts.unshift(c.kind === "grade" ? "#" : `${c.kind}:${norm(c.name)}`);
      c = c.parent_id ? byId.get(String(c.parent_id)) : undefined;
    }
    return parts.join("/");
  };
  const itemCount = (ownerId: string) =>
    ITEM_TABLES.filter(({ t }) => tableExists(t)).reduce(
      (n, { t }) => n + Number(get(`SELECT COUNT(*) AS n FROM ${t} x JOIN folders f ON f.id = x.folder_id WHERE f.child_id = ?`, ownerId)?.n || 0),
      0
    );

  const owners = (all("SELECT DISTINCT child_id FROM folders WHERE child_id NOT LIKE 'lib:%'") as Array<{ child_id: string }>)
    .map((r) => r.child_id)
    .filter((id) => kidIds.has(id));
  const groups = new Map<string, string[]>();
  for (const id of owners) {
    const lib = libOf.get(id)!;
    groups.set(lib, [...(groups.get(lib) || []), id]);
  }

  const libReport: Array<Record<string, unknown>> = [];
  for (const [lib, members] of groups) {
    const libHasTree = Boolean(get("SELECT 1 FROM folders WHERE child_id = ? LIMIT 1", lib));
    const ranked = [...members].sort((a, b) => itemCount(b) - itemCount(a));
    let mergeFrom = ranked;
    let survivor: string | null = null;
    if (!libHasTree) {
      survivor = ranked[0];
      bump("folders_to_library", run("UPDATE folders SET child_id = ? WHERE child_id = ?", lib, survivor));
      for (const tbl of ["content_quarantine", "verify_log"]) if (tableExists(tbl)) run(`UPDATE ${tbl} SET child_id = ? WHERE child_id = ?`, lib, survivor);
      mergeFrom = ranked.slice(1);
    }
    for (const member of mergeFrom) {
      const libRows = all("SELECT * FROM folders WHERE child_id = ?", lib);
      const libById = new Map(libRows.map((r) => [String(r.id), r]));
      const libByPath = new Map<string, string>();
      for (const r of libRows) {
        const p = folderPath(r, libById);
        if (!libByPath.has(p)) libByPath.set(p, String(r.id));
      }
      const libRoot = libRows.find((r) => !r.parent_id && r.kind === "grade");
      const rows = all("SELECT * FROM folders WHERE child_id = ?", member);
      const byId = new Map(rows.map((r) => [String(r.id), r]));
      const depth = (r: Row) => folderPath(r, byId).split("/").length;
      rows.sort((a, b) => depth(a) - depth(b));
      const mapping = new Map<string, string>();
      const toDelete: string[] = [];
      for (const r of rows) {
        const p = folderPath(r, byId);
        const target = libByPath.get(p);
        if (target) {
          mergeFolderContents(String(r.id), target);
          mapping.set(String(r.id), target);
          toDelete.push(String(r.id));
          bump("folders_merged");
        } else {
          const newParent = r.parent_id
            ? mapping.get(String(r.parent_id)) || String(r.parent_id)
            : r.kind === "grade"
              ? null
              : libRoot
                ? String(libRoot.id)
                : null;
          run("UPDATE folders SET child_id = ?, parent_id = ? WHERE id = ?", lib, newParent, r.id);
          mapping.set(String(r.id), String(r.id));
          libByPath.set(p, String(r.id));
          bump("folders_moved_unique");
        }
      }
      // Matched copies are now empty: delete deepest first (nothing left to cascade).
      for (const id of toDelete.reverse()) {
        const left = ITEM_TABLES.filter(({ t }) => tableExists(t)).reduce(
          (n, { t }) => n + Number(get(`SELECT COUNT(*) AS n FROM ${t} WHERE folder_id = ?`, id)?.n || 0),
          0
        );
        const kidsLeft = Number(get("SELECT COUNT(*) AS n FROM folders WHERE parent_id = ? AND id NOT IN (" + toDelete.map(() => "?").join(",") + ")", id, ...toDelete)?.n || 0);
        if (left > 0 || kidsLeft > 0) throw new Error(`folder ${id} not empty after merge (items=${left}, subfolders=${kidsLeft})`);
        bump("dup_folders_removed", run("DELETE FROM folders WHERE id = ?", id));
      }
      // Quarantine: re-label, drop rows that duplicate the survivor's.
      if (tableExists("content_quarantine")) {
        const seen = new Set(
          all("SELECT item_type, folder_id, reason, row_json FROM content_quarantine WHERE child_id = ?", lib).map((q) => {
            const r = JSON.parse(String(q.row_json || "{}")) as Row;
            return `${q.item_type}|${q.folder_id}|${q.reason}|${norm(r.word ?? r.front ?? r.prompt ?? "")}`;
          })
        );
        for (const q of all("SELECT * FROM content_quarantine WHERE child_id = ?", member)) {
          const r = JSON.parse(String(q.row_json || "{}")) as Row;
          const k = `${q.item_type}|${q.folder_id}|${q.reason}|${norm(r.word ?? r.front ?? r.prompt ?? "")}`;
          if (seen.has(k)) bump("dup_quarantine_removed", run("DELETE FROM content_quarantine WHERE id = ?", q.id));
          else {
            seen.add(k);
            run("UPDATE content_quarantine SET child_id = ? WHERE id = ?", lib, q.id);
          }
        }
      }
      if (tableExists("verify_log")) bump("dup_verify_log_removed", run("DELETE FROM verify_log WHERE child_id = ?", member));
    }
    libReport.push({ lib, members, survivor, merged: mergeFrom });
  }

  const leftover = Number(get("SELECT COUNT(*) AS n FROM folders WHERE child_id NOT LIKE 'lib:%' AND child_id IN (SELECT id FROM children)")?.n || 0);
  const fk = all("PRAGMA foreign_key_check");
  if (fk.length) throw new Error(`foreign key problems: ${fk.length}`);
  run(
    "INSERT INTO app_settings (key, value, updated_at) VALUES ('shared_library_v1', ?, ?) ON CONFLICT(key) DO UPDATE SET updated_at = excluded.updated_at",
    now, now
  );
  console.log(JSON.stringify({ dry: DRY, libraries: libReport, stats, leftover_child_folders: leftover }, null, 1));
  db.exec(DRY ? "ROLLBACK" : "COMMIT");
} catch (err) {
  db.exec("ROLLBACK");
  console.error("MIGRATION FAILED (rolled back):", err instanceof Error ? err.message : err);
  process.exit(1);
}
