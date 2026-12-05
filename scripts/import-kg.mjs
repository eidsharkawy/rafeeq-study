import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const engineUrl = pathToFileURL(path.resolve(process.cwd(), "src/lib/kg-engine.ts")).href;
const { validateKgSeed, validateCrossFileEmojis } = await import(engineUrl);

const KG_DDL = `
  CREATE TABLE IF NOT EXISTS kg_units (
    id TEXT PRIMARY KEY,
    library_id TEXT NOT NULL,
    track TEXT NOT NULL,
    title TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    icon TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '#2457A7',
    sort_order INTEGER NOT NULL DEFAULT 0,
    activities_json TEXT NOT NULL DEFAULT '[]',
    items_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_kg_units_library ON kg_units(library_id, sort_order);

  CREATE TABLE IF NOT EXISTS kg_progress (
    child_id TEXT NOT NULL,
    unit_id TEXT NOT NULL,
    activity TEXT NOT NULL,
    stars INTEGER NOT NULL DEFAULT 0,
    plays INTEGER NOT NULL DEFAULT 0,
    best_mistakes INTEGER,
    xp INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (child_id, unit_id, activity)
  );
`;

function parseArgs(argv) {
  let validateOnly = false;
  let dbPath = path.join(process.cwd(), "data", "rafeeq.db");
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--validate-only") {
      validateOnly = true;
    } else if (a === "--db") {
      dbPath = path.resolve(process.cwd(), argv[++i] || "");
    } else if (a === "--file") {
      files.push(path.resolve(process.cwd(), argv[++i] || ""));
    }
  }
  if (files.length === 0) {
    files.push(
      path.resolve(process.cwd(), "data-seed/kg/kg1.json"),
      path.resolve(process.cwd(), "data-seed/kg/kg2.json")
    );
  }
  return { validateOnly, dbPath, files };
}

const { validateOnly, dbPath, files } = parseArgs(process.argv.slice(2));
const loaded = [];
const allErrors = [];
const globalUnitIds = new Set();

for (const file of files) {
  if (!fs.existsSync(file)) {
    allErrors.push(`Seed file not found: ${file}`);
    continue;
  }
  const raw = fs.readFileSync(file, "utf8");
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    allErrors.push(`Invalid JSON in ${file}: ${err instanceof Error ? err.message : String(err)}`);
    continue;
  }

  const res = validateKgSeed(parsed, raw);
  if (!res.valid) {
    for (const e of res.errors) allErrors.push(`${path.basename(file)}: ${e}`);
  } else {
    for (const u of parsed.units) {
      if (globalUnitIds.has(u.id)) {
        allErrors.push(`Duplicate unit id across files: ${u.id}`);
      }
      globalUnitIds.add(u.id);
    }
    loaded.push({ file, parsed, summary: res.summary });
  }
}

if (loaded.length > 1) {
  for (const dupErr of validateCrossFileEmojis(loaded.map((e) => e.parsed))) {
    allErrors.push(dupErr);
  }
}

if (allErrors.length > 0) {
  console.error("KG seed validation FAILED:");
  for (const err of allErrors) console.error("  -", err);
  process.exit(1);
}

for (const entry of loaded) {
  const s = entry.summary;
  console.log(
    `[OK] ${path.basename(entry.file)} (${s.library_id}): ${s.units} units | ` +
      `ar_book=${s.byTrack.ar_book.items}, math_book=${s.byTrack.math_book.items}, en_book=${s.byTrack.en_book.items}, ` +
      `ar_letters=${s.byTrack.ar_letters.items}, en_letters=${s.byTrack.en_letters.items}, ` +
      `numbers=${s.byTrack.numbers.items}, ar_words=${s.byTrack.ar_words.items}, ` +
      `en_words=${s.byTrack.en_words.items}, colors=${s.byTrack.colors.items}, shapes=${s.byTrack.shapes.items}`
  );
}

if (validateOnly) {
  console.log("Validation passed with 0 errors.");
  process.exit(0);
}

fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec("PRAGMA busy_timeout = 5000;");
db.exec(KG_DDL);

const now = new Date().toISOString();
const checkStmt = db.prepare("SELECT id FROM kg_units WHERE id = ?");
const insertStmt = db.prepare(`
  INSERT INTO kg_units (
    id, library_id, track, title, subtitle, icon, color, sort_order,
    activities_json, items_json, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const updateStmt = db.prepare(`
  UPDATE kg_units SET
    library_id = ?, track = ?, title = ?, subtitle = ?, icon = ?, color = ?,
    sort_order = ?, activities_json = ?, items_json = ?, updated_at = ?
  WHERE id = ?
`);

let totalInserted = 0;
let totalUpdated = 0;

db.exec("BEGIN");
try {
  for (const entry of loaded) {
    let inserted = 0;
    let updated = 0;
    const lib = entry.parsed.library_id;
    for (const u of entry.parsed.units) {
      const actJson = JSON.stringify(u.activities);
      const itemsJson = JSON.stringify(u.items);
      const existing = checkStmt.get(u.id);
      if (!existing) {
        insertStmt.run(
          u.id,
          lib,
          u.track,
          u.title,
          u.subtitle || "",
          u.icon || "",
          u.color || "#2457A7",
          Number(u.sort_order) || 0,
          actJson,
          itemsJson,
          now,
          now
        );
        inserted += 1;
      } else {
        updateStmt.run(
          lib,
          u.track,
          u.title,
          u.subtitle || "",
          u.icon || "",
          u.color || "#2457A7",
          Number(u.sort_order) || 0,
          actJson,
          itemsJson,
          now,
          u.id
        );
        updated += 1;
      }
    }
    totalInserted += inserted;
    totalUpdated += updated;
    console.log(`Imported ${lib}: inserted=${inserted}, updated=${updated}`);
  }
  db.exec("COMMIT");
} catch (err) {
  db.exec("ROLLBACK");
  throw err;
} finally {
  db.close();
}

console.log(`Total KG units: inserted=${totalInserted}, updated=${totalUpdated}`);
