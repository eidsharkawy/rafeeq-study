import { getDb, getSetting, libraryIdForChild, setSetting } from "./db";
import { kgActivityCredit, recordCompetitionActivity } from "./competition-activity";
import { awardActivityXp } from "./gamification";
import {
  KG_TRACKS,
  clampMistakes,
  computeStars,
  type KgActivityKind,
  type KgItem,
  type KgLibraryId,
  type KgTrack,
  type KgUnit,
} from "./kg-engine";

/**
 * KG1 / KG2 interactive content (رياض الأطفال).
 * Additive only: `kg_units` and `kg_progress` created lazily with CREATE TABLE IF NOT EXISTS.
 */

export const KG_DDL = `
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

let schemaReady = false;
export function ensureKgSchema() {
  if (schemaReady) return;
  getDb().exec(KG_DDL);
  schemaReady = true;
}

function db() {
  ensureKgSchema();
  return getDb();
}

const nowIso = () => new Date().toISOString();

// ============================================================================ feature flag

export const KG_SETTING = "kg_all";

export function kgForEveryone(): boolean {
  const env = (process.env.KG_ALL || "").trim().toLowerCase();
  if (env === "1" || env === "true") return true;
  return getSetting(KG_SETTING) === "1";
}

export function kgFlagSource(): "env" | "setting" | "off" {
  const env = (process.env.KG_ALL || "").trim().toLowerCase();
  if (env === "1" || env === "true") return "env";
  return getSetting(KG_SETTING) === "1" ? "setting" : "off";
}

export function setKgForEveryone(on: boolean) {
  setSetting(KG_SETTING, on ? "1" : "0");
}

export function isKgLibrary(libId: string | null | undefined): libId is KgLibraryId {
  return libId === "lib:kg1" || libId === "lib:kg2";
}

export function kgEnabledFor(parent: { role: string } | null | undefined): boolean {
  if (!parent) return false;
  return parent.role === "owner" || kgForEveryone();
}

export function kgEnabledForChild(childId: string | null | undefined): boolean {
  if (!childId) return false;
  const lib = libraryIdForChild(childId);
  if (!isKgLibrary(lib)) return false;
  if (kgForEveryone()) return true;
  const row = db()
    .prepare("SELECT p.role AS role FROM children c JOIN parents p ON p.id = c.parent_id WHERE c.id = ?")
    .get(childId) as { role?: string } | undefined;
  return row?.role === "owner";
}

// ============================================================================ rows & parsing

interface RawUnitRow {
  id: string;
  library_id: string;
  track: string;
  title: string;
  subtitle: string;
  icon: string;
  color: string;
  sort_order: number;
  activities_json: string;
  items_json: string;
}

interface RawProgressRow {
  unit_id: string;
  activity: string;
  stars: number;
  plays: number;
  best_mistakes: number | null;
  xp: number;
  completed_at: string | null;
}

function parseJsonArray<T>(raw: string): T[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function parseActivities(raw: string): KgActivityKind[] {
  const parsed = parseJsonArray<unknown>(raw);
  const out: KgActivityKind[] = [];
  for (const entry of parsed) {
    if (typeof entry === "string") {
      out.push(entry as KgActivityKind);
    } else if (entry && typeof entry === "object" && typeof (entry as { type?: unknown }).type === "string") {
      out.push((entry as { type: string }).type as KgActivityKind);
    }
  }
  return out;
}

function rowToUnit(row: RawUnitRow): KgUnit {
  return {
    id: row.id,
    library_id: row.library_id as KgLibraryId,
    track: row.track as KgTrack,
    title: row.title,
    subtitle: row.subtitle,
    icon: row.icon,
    color: row.color,
    sort_order: Number(row.sort_order) || 0,
    activities: parseActivities(row.activities_json),
    items: parseJsonArray<KgItem>(row.items_json),
  };
}

export interface KgUnitListItem {
  id: string;
  track: KgTrack;
  title: string;
  subtitle: string;
  icon: string;
  color: string;
  sort_order: number;
  activities: KgActivityKind[];
  item_count: number;
  progress: {
    done: number;
    total: number;
    stars: number;
    maxStars: number;
    completed: boolean;
  };
}

export interface KgLibraryListing {
  library_id: KgLibraryId;
  grade: "KG1" | "KG2";
  total_stars: number;
  max_stars: number;
  completed_units: number;
  total_units: number;
  units: KgUnitListItem[];
}

export function listKgUnits(libraryId: KgLibraryId, childId?: string | null): KgLibraryListing {
  const rows = db()
    .prepare(
      `SELECT id, library_id, track, title, subtitle, icon, color, sort_order, activities_json, items_json
       FROM kg_units WHERE library_id = ?`
    )
    .all(libraryId) as unknown as RawUnitRow[];

  const progressMap = new Map<string, Map<string, RawProgressRow>>();
  if (childId) {
    const pRows = db()
      .prepare(
        `SELECT unit_id, activity, stars, plays, best_mistakes, xp, completed_at
         FROM kg_progress WHERE child_id = ?`
      )
      .all(childId) as unknown as RawProgressRow[];
    for (const p of pRows) {
      let byAct = progressMap.get(p.unit_id);
      if (!byAct) {
        byAct = new Map<string, RawProgressRow>();
        progressMap.set(p.unit_id, byAct);
      }
      byAct.set(p.activity, p);
    }
  }

  const trackRank = new Map<string, number>(KG_TRACKS.map((t, idx) => [t, idx]));
  rows.sort((a, b) => {
    const ta = trackRank.get(a.track) ?? 99;
    const tb = trackRank.get(b.track) ?? 99;
    if (ta !== tb) return ta - tb;
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.id.localeCompare(b.id);
  });

  let totalStars = 0;
  let maxStars = 0;
  let completedUnits = 0;

  const units: KgUnitListItem[] = rows.map((row) => {
    const activities = parseActivities(row.activities_json);
    const items = parseJsonArray<KgItem>(row.items_json);
    const unitProg = progressMap.get(row.id);

    let done = 0;
    let stars = 0;
    for (const act of activities) {
      const p = unitProg?.get(act);
      if (p?.completed_at) {
        done += 1;
        stars += Number(p.stars) || 0;
      }
    }
    const unitMaxStars = activities.length * 3;
    const completed = activities.length > 0 && done >= activities.length;
    totalStars += stars;
    maxStars += unitMaxStars;
    if (completed) completedUnits += 1;

    return {
      id: row.id,
      track: row.track as KgTrack,
      title: row.title,
      subtitle: row.subtitle,
      icon: row.icon,
      color: row.color,
      sort_order: Number(row.sort_order) || 0,
      activities,
      item_count: items.length,
      progress: {
        done,
        total: activities.length,
        stars,
        maxStars: unitMaxStars,
        completed,
      },
    };
  });

  return {
    library_id: libraryId,
    grade: libraryId === "lib:kg1" ? "KG1" : "KG2",
    total_stars: totalStars,
    max_stars: maxStars,
    completed_units: completedUnits,
    total_units: units.length,
    units,
  };
}

export interface KgActivityProgress {
  activity: KgActivityKind;
  stars: number;
  plays: number;
  best_mistakes: number | null;
  completed: boolean;
}

export interface KgUnitDetail {
  unit: KgUnit;
  neighbors: KgUnit[];
  progress: Record<string, KgActivityProgress>;
  unitCompleted: boolean;
  nextUnitId: string | null;
}

export function getKgUnit(unitId: string, childId?: string | null): KgUnitDetail | null {
  const row = db()
    .prepare(
      `SELECT id, library_id, track, title, subtitle, icon, color, sort_order, activities_json, items_json
       FROM kg_units WHERE id = ?`
    )
    .get(unitId) as unknown as RawUnitRow | undefined;
  if (!row) return null;

  const unit = rowToUnit(row);

  // Fetch neighboring units in the same library/track (used for KG2 distractors and nextUnitId)
  const siblingRows = db()
    .prepare(
      `SELECT id, library_id, track, title, subtitle, icon, color, sort_order, activities_json, items_json
       FROM kg_units WHERE library_id = ? ORDER BY sort_order ASC, id ASC`
    )
    .all(unit.library_id) as unknown as RawUnitRow[];

  const trackRank = new Map<string, number>(KG_TRACKS.map((t, idx) => [t, idx]));
  siblingRows.sort((a, b) => {
    const ta = trackRank.get(a.track) ?? 99;
    const tb = trackRank.get(b.track) ?? 99;
    if (ta !== tb) return ta - tb;
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.id.localeCompare(b.id);
  });

  const idx = siblingRows.findIndex((r) => r.id === unit.id);
  const nextUnitId = idx >= 0 && idx + 1 < siblingRows.length ? siblingRows[idx + 1].id : null;

  const neighbors = siblingRows
    .filter((r) => r.track === unit.track && r.id !== unit.id)
    .slice(0, 3)
    .map(rowToUnit);

  const progress: Record<string, KgActivityProgress> = {};
  let completedCount = 0;

  if (childId) {
    const pRows = db()
      .prepare(
        `SELECT unit_id, activity, stars, plays, best_mistakes, xp, completed_at
         FROM kg_progress WHERE child_id = ? AND unit_id = ?`
      )
      .all(childId, unit.id) as unknown as RawProgressRow[];
    const byAct = new Map(pRows.map((p) => [p.activity, p]));
    for (const act of unit.activities) {
      const p = byAct.get(act);
      const completed = Boolean(p?.completed_at);
      if (completed) completedCount += 1;
      progress[act] = {
        activity: act,
        stars: p ? Number(p.stars) || 0 : 0,
        plays: p ? Number(p.plays) || 0 : 0,
        best_mistakes: p?.best_mistakes ?? null,
        completed,
      };
    }
  } else {
    for (const act of unit.activities) {
      progress[act] = {
        activity: act,
        stars: 0,
        plays: 0,
        best_mistakes: null,
        completed: false,
      };
    }
  }

  return {
    unit,
    neighbors,
    progress,
    unitCompleted: unit.activities.length > 0 && completedCount >= unit.activities.length,
    nextUnitId,
  };
}

export class KgProgressError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function recordKgProgress(
  childId: string,
  unitId: string,
  activity: KgActivityKind,
  rawMistakes: unknown
): {
  stars: 1 | 2 | 3;
  bestStars: number;
  plays: number;
  xp: number;
  unitCompleted: boolean;
  bonusXp: number;
} {
  const childLib = libraryIdForChild(childId);
  const row = db()
    .prepare(
      `SELECT id, library_id, track, title, subtitle, icon, color, sort_order, activities_json, items_json
       FROM kg_units WHERE id = ?`
    )
    .get(unitId) as unknown as RawUnitRow | undefined;

  if (!row || !isKgLibrary(childLib) || row.library_id !== childLib) {
    throw new KgProgressError("الوحدة غير موجودة", 404);
  }

  const unit = rowToUnit(row);
  if (!unit.activities.includes(activity)) {
    throw new KgProgressError("النشاط غير موجود في هذه الوحدة", 400);
  }

  const mistakes = clampMistakes(rawMistakes);
  const stars = computeStars(mistakes);
  const now = nowIso();
  // Every finished KG activity counts in the family competition.
  const credit = kgActivityCredit(stars);
  recordCompetitionActivity(childId, "kg", credit.answered, credit.correct, `${unitId}:${activity}`);

  const existing = db()
    .prepare(
      `SELECT stars, plays, best_mistakes, xp, completed_at
       FROM kg_progress WHERE child_id = ? AND unit_id = ? AND activity = ?`
    )
    .get(childId, unitId, activity) as unknown as RawProgressRow | undefined;

  const isFirstCompletion = !existing?.completed_at;
  let grantedXp = 0;
  if (isFirstCompletion) {
    grantedXp = awardActivityXp(
      childId,
      "kg_activity",
      stars === 3 ? 7 : 5,
      `${unitId}:${activity}`,
      60
    );
  }

  const bestStars = Math.max(stars, Number(existing?.stars ?? 0));
  const plays = Number(existing?.plays ?? 0) + 1;
  const bestMistakes =
    existing?.best_mistakes === null || existing?.best_mistakes === undefined
      ? mistakes
      : Math.min(Number(existing.best_mistakes), mistakes);
  const totalXp = Number(existing?.xp ?? 0) + grantedXp;
  const completedAt = existing?.completed_at || now;

  db()
    .prepare(
      `INSERT INTO kg_progress
         (child_id, unit_id, activity, stars, plays, best_mistakes, xp, completed_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(child_id, unit_id, activity) DO UPDATE SET
         stars = excluded.stars,
         plays = excluded.plays,
         best_mistakes = excluded.best_mistakes,
         xp = excluded.xp,
         completed_at = excluded.completed_at,
         updated_at = excluded.updated_at`
    )
    .run(childId, unitId, activity, bestStars, plays, bestMistakes, totalXp, completedAt, now);

  // Check if all activities in this unit are completed
  const completedRows = db()
    .prepare(
      `SELECT activity FROM kg_progress
       WHERE child_id = ? AND unit_id = ? AND activity != '__unit__' AND completed_at IS NOT NULL`
    )
    .all(childId, unitId) as unknown as Array<{ activity: string }>;

  const doneSet = new Set(completedRows.map((r) => r.activity));
  const unitCompleted = unit.activities.length > 0 && unit.activities.every((a) => doneSet.has(a));
  let bonusXp = 0;

  if (unitCompleted) {
    const marker = db()
      .prepare(
        `INSERT OR IGNORE INTO kg_progress
           (child_id, unit_id, activity, stars, plays, best_mistakes, xp, completed_at, updated_at)
         VALUES (?, ?, '__unit__', 3, 1, 0, 0, ?, ?)`
      )
      .run(childId, unitId, now, now);

    if (marker.changes > 0) {
      bonusXp = awardActivityXp(childId, "kg_unit", 15, unitId, 60);
      db()
        .prepare("UPDATE kg_progress SET xp = ? WHERE child_id = ? AND unit_id = ? AND activity = '__unit__'")
        .run(bonusXp, childId, unitId);
    }
  }

  return {
    stars,
    bestStars,
    plays,
    xp: grantedXp,
    unitCompleted,
    bonusXp,
  };
}

export interface KgWeeklyStats {
  libraryId: "lib:kg1" | "lib:kg2";
  activitiesThisWeek: number;
  starsThisWeek: number;
  unitsCompletedTotal: number;
  totalUnits: number;
  totalStars: number;
  maxStars: number;
  xpThisWeek: number;
}

/** Read-only weekly KG progress summary for parent reports (never creates/alters tables). */
export function getKgWeeklyStats(
  childId: string,
  startIso: string,
  endIso: string
): KgWeeklyStats | null {
  try {
    const d = getDb();
    const tables = new Set(
      (
        d
          .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('kg_units','kg_progress')")
          .all() as Array<{ name: string }>
      ).map((r) => r.name)
    );
    if (!tables.has("kg_units") || !tables.has("kg_progress")) return null;

    const childLib = libraryIdForChild(childId);
    const hasProgress = Number(
      (
        d
          .prepare("SELECT COUNT(*) AS n FROM kg_progress WHERE child_id = ?")
          .get(childId) as { n: number }
      ).n || 0
    );
    if (!isKgLibrary(childLib) && hasProgress === 0) return null;

    let libraryId: "lib:kg1" | "lib:kg2" = isKgLibrary(childLib) ? childLib : "lib:kg1";
    if (!isKgLibrary(childLib)) {
      const inferred = d
        .prepare(
          `SELECT u.library_id FROM kg_progress p JOIN kg_units u ON u.id = p.unit_id
           WHERE p.child_id = ? LIMIT 1`
        )
        .get(childId) as { library_id?: string } | undefined;
      if (inferred?.library_id && isKgLibrary(inferred.library_id)) {
        libraryId = inferred.library_id;
      }
    }

    const unitsRows = d
      .prepare("SELECT id, activities_json FROM kg_units WHERE library_id = ?")
      .all(libraryId) as Array<{ id: string; activities_json: string }>;
    const totalUnits = unitsRows.length;
    if (totalUnits === 0 && hasProgress === 0) return null;

    let maxStars = 0;
    for (const u of unitsRows) {
      maxStars += parseActivities(u.activities_json).length * 3;
    }

    const tot = d
      .prepare(
        `SELECT COALESCE(SUM(CASE WHEN activity != '__unit__' THEN stars ELSE 0 END), 0) AS stars,
                COUNT(DISTINCT CASE WHEN activity = '__unit__' THEN unit_id END) AS units_done
         FROM kg_progress WHERE child_id = ?`
      )
      .get(childId) as { stars: number; units_done: number };

    const week = d
      .prepare(
        `SELECT COUNT(CASE WHEN activity != '__unit__' THEN 1 END) AS acts,
                COALESCE(SUM(CASE WHEN activity != '__unit__' THEN stars ELSE 0 END), 0) AS stars,
                COALESCE(SUM(xp), 0) AS xp
         FROM kg_progress
         WHERE child_id = ? AND updated_at >= ? AND updated_at < ?`
      )
      .get(childId, startIso, endIso) as { acts: number; stars: number; xp: number };

    const activitiesThisWeek = Number(week.acts || 0);
    if (totalUnits === 0 && activitiesThisWeek === 0 && Number(tot.units_done || 0) === 0) {
      return null;
    }

    return {
      libraryId,
      activitiesThisWeek,
      starsThisWeek: Number(week.stars || 0),
      unitsCompletedTotal: Number(tot.units_done || 0),
      totalUnits,
      totalStars: Number(tot.stars || 0),
      maxStars,
      xpThisWeek: Number(week.xp || 0),
    };
  } catch {
    return null;
  }
}
