#!/usr/bin/env node
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const DDL = `
  CREATE TABLE IF NOT EXISTS science_labs (
    id TEXT PRIMARY KEY,
    library_id TEXT NOT NULL,
    subject_folder_id TEXT NOT NULL,
    unit_folder_id TEXT NOT NULL UNIQUE,
    chapter_folder_id TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    goal TEXT NOT NULL,
    tools_json TEXT NOT NULL DEFAULT '[]',
    steps_json TEXT NOT NULL DEFAULT '[]',
    observe TEXT NOT NULL DEFAULT '',
    explanation TEXT NOT NULL DEFAULT '',
    safety_note TEXT NOT NULL DEFAULT '',
    needs_adult INTEGER NOT NULL DEFAULT 0,
    predict_prompt TEXT NOT NULL DEFAULT '',
    predict_reveal TEXT NOT NULL DEFAULT '',
    checks_json TEXT NOT NULL DEFAULT '[]',
    sim_json TEXT NOT NULL DEFAULT '',
    source_pages TEXT NOT NULL DEFAULT '',
    book_id TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_science_labs_subject ON science_labs(subject_folder_id);
  CREATE INDEX IF NOT EXISTS idx_science_labs_unit ON science_labs(unit_folder_id);

  CREATE TABLE IF NOT EXISTS science_lab_progress (
    child_id TEXT NOT NULL,
    lab_id TEXT NOT NULL,
    predicted INTEGER NOT NULL DEFAULT 0,
    revealed INTEGER NOT NULL DEFAULT 0,
    checks_correct INTEGER NOT NULL DEFAULT 0,
    checks_total INTEGER NOT NULL DEFAULT 0,
    completed INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    xp INTEGER NOT NULL DEFAULT 0,
    answers_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (child_id, lab_id)
  );
`;

function parseArgs(argv) {
  let dbPath = "";
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--db" && argv[i + 1]) {
      dbPath = argv[++i];
    } else if (a === "--file" && argv[i + 1]) {
      files.push(argv[++i]);
    }
  }
  return { dbPath, files };
}

function deterministicLabId(unitFolderId) {
  const clean = String(unitFolderId || "")
    .replace(/^fld-/, "")
    .replace(/[^a-zA-Z0-9_-]/g, "");
  if (!clean) throw new Error(`Invalid unit_folder_id: ${unitFolderId}`);
  return `lab-${clean}`;
}

function main() {
  const { dbPath, files } = parseArgs(process.argv.slice(2));
  if (!dbPath) {
    console.error("Usage: node scripts/import-science-labs.mjs --db <path> [--file data-seed/science-lab/lib-p4.json ...]");
    process.exit(1);
  }
  const resolvedDb = path.resolve(dbPath);
  if (!fs.existsSync(resolvedDb)) {
    console.error(`Database file not found: ${resolvedDb}`);
    process.exit(1);
  }

  const seedFiles =
    files.length > 0
      ? files
      : ["data-seed/science-lab/lib-p4.json", "data-seed/science-lab/lib-m2.json"];

  const db = new DatabaseSync(resolvedDb);
  db.exec(DDL);

  const checkFolderStmt = db.prepare("SELECT id FROM folders WHERE id = ?");
  const existingLabStmt = db.prepare("SELECT id FROM science_labs WHERE unit_folder_id = ?");
  const upsertStmt = db.prepare(`
    INSERT INTO science_labs (
      id, library_id, subject_folder_id, unit_folder_id, chapter_folder_id,
      title, goal, tools_json, steps_json, observe, explanation,
      safety_note, needs_adult, predict_prompt, predict_reveal,
      checks_json, sim_json, source_pages, book_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(unit_folder_id) DO UPDATE SET
      library_id = excluded.library_id,
      subject_folder_id = excluded.subject_folder_id,
      chapter_folder_id = excluded.chapter_folder_id,
      title = excluded.title,
      goal = excluded.goal,
      tools_json = excluded.tools_json,
      steps_json = excluded.steps_json,
      observe = excluded.observe,
      explanation = excluded.explanation,
      safety_note = excluded.safety_note,
      needs_adult = excluded.needs_adult,
      predict_prompt = excluded.predict_prompt,
      predict_reveal = excluded.predict_reveal,
      checks_json = excluded.checks_json,
      sim_json = excluded.sim_json,
      source_pages = excluded.source_pages,
      book_id = excluded.book_id
  `);

  let inserted = 0;
  let updated = 0;
  let skippedMissingFolder = 0;

  db.exec("BEGIN");
  try {
    for (const relFile of seedFiles) {
      const fullFile = path.resolve(relFile);
      const raw = JSON.parse(fs.readFileSync(fullFile, "utf8"));
      const libraryId = String(raw.library_id || "");
      const subjectFolderId = String(raw.subject_folder_id || "");
      const bookId = String(raw.book_id || "");
      const labs = Array.isArray(raw.labs) ? raw.labs : [];

      if (!checkFolderStmt.get(subjectFolderId)) {
        console.warn(`[SKIP FILE] Subject folder missing in DB: ${subjectFolderId} (${relFile})`);
        skippedMissingFolder += labs.length;
        continue;
      }

      for (const lab of labs) {
        const unitFolderId = String(lab.unit_folder_id || "").trim();
        if (!unitFolderId || !checkFolderStmt.get(unitFolderId)) {
          console.warn(`[SKIP LAB] Unit folder missing in DB: ${unitFolderId || "(empty)"}`);
          skippedMissingFolder += 1;
          continue;
        }
        const chapterFolderId = String(lab.chapter_folder_id || "").trim();
        const existing = existingLabStmt.get(unitFolderId);
        const labId = existing?.id || deterministicLabId(unitFolderId);
        const simJson = lab.sim ? JSON.stringify(lab.sim) : "";
        const now = new Date().toISOString();

        upsertStmt.run(
          labId,
          libraryId,
          subjectFolderId,
          unitFolderId,
          chapterFolderId,
          String(lab.title || "").trim(),
          String(lab.goal || "").trim(),
          JSON.stringify(Array.isArray(lab.tools) ? lab.tools : []),
          JSON.stringify(Array.isArray(lab.steps) ? lab.steps : []),
          String(lab.observe || "").trim(),
          String(lab.explanation || "").trim(),
          String(lab.safety_note || "").trim(),
          lab.needs_adult ? 1 : 0,
          String(lab.predict_prompt || "").trim(),
          String(lab.predict_reveal || "").trim(),
          JSON.stringify(Array.isArray(lab.checks) ? lab.checks : []),
          simJson,
          String(lab.source_pages || "").trim(),
          bookId,
          now
        );

        if (existing) updated += 1;
        else inserted += 1;
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  console.log(JSON.stringify({ inserted, updated, skippedMissingFolder }, null, 2));
}

main();
