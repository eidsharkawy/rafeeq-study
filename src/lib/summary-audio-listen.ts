import crypto from "node:crypto";
import { getDb } from "./db";
import { dayKey } from "./dates";
import { awardActivityXp } from "./gamification";
import {
  LISTEN_XP_DAILY_CAP,
  creditableListenInterval,
  listenCoveredSec,
  listenEntitledXp,
  listenLessonCapToday,
  mergeListenIntervals,
  type ListenInterval,
} from "./summary-audio-listen-core";

/**
 * Server-side listening tracker for the spoken lesson summary.
 *
 * The player opens a session (start) and heartbeats its real playhead
 * position while playing; the server only credits intervals the wall
 * clock allows (see creditableListenInterval), unions them per
 * child/lesson/day, and grants XP incrementally as coverage grows —
 * subject to the per-lesson cap (full first day, half on review days)
 * and the 30 XP/day listening cap. XP lands in xp_events as
 * kind='summary-audio', ref=folderId, so it shows in «سجلي» and feeds
 * the separate competition listening bonus.
 */

export const SUMMARY_AUDIO_LISTEN_DDL = `
  CREATE TABLE IF NOT EXISTS summary_audio_listen_sessions (
    id TEXT PRIMARY KEY,
    child_id TEXT NOT NULL,
    folder_id TEXT NOT NULL,
    duration_sec REAL NOT NULL DEFAULT 0,
    last_pos_sec REAL NOT NULL DEFAULT 0,
    last_seen_at INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS summary_audio_listen_days (
    child_id TEXT NOT NULL,
    folder_id TEXT NOT NULL,
    day TEXT NOT NULL,
    intervals_json TEXT NOT NULL DEFAULT '[]',
    covered_sec REAL NOT NULL DEFAULT 0,
    xp_awarded INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (child_id, folder_id, day)
  );
`;

let schemaReady = false;
export function ensureSummaryAudioListenSchema() {
  if (schemaReady) return;
  getDb().exec(SUMMARY_AUDIO_LISTEN_DDL);
  schemaReady = true;
}

const SESSION_MAX_AGE_MS = 6 * 60 * 60 * 1000;

export interface ListenProgress {
  sessionId: string;
  coveredSec: number;
  durationSec: number;
  coveragePct: number;
  /** XP granted by this heartbeat. */
  xpGranted: number;
  /** Total listening XP for this lesson today. */
  xpTodayLesson: number;
  /** This lesson's cap today (full first day, half on review days). */
  xpCapToday: number;
  /** Listening XP across all lessons today (daily cap 30). */
  xpTodayTotal: number;
  completed: boolean;
}

/** Server-known duration wins; the client's is only a fallback. */
function resolveDuration(folderId: string, clientDurationSec: number): number {
  try {
    const row = getDb()
      .prepare("SELECT duration_sec FROM summary_audio WHERE folder_id = ? AND status = 'ready'")
      .get(folderId) as { duration_sec: number } | undefined;
    const server = Number(row?.duration_sec || 0);
    if (server > 0) return server;
  } catch {
    /* summary_audio table may not exist yet */
  }
  const client = Number(clientDurationSec);
  return Number.isFinite(client) && client >= 15 && client <= 3600 ? client : 0;
}

function parseIntervals(json: string): ListenInterval[] {
  try {
    const v = JSON.parse(json || "[]") as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter(
      (x): x is ListenInterval =>
        Array.isArray(x) && x.length === 2 && x.every((n) => Number.isFinite(Number(n)))
    ) as ListenInterval[];
  } catch {
    return [];
  }
}

function heardBeforeToday(childId: string, folderId: string, today: string): boolean {
  const row = getDb()
    .prepare(
      "SELECT 1 AS id FROM summary_audio_listen_days WHERE child_id = ? AND folder_id = ? AND day < ? AND xp_awarded > 0 LIMIT 1"
    )
    .get(childId, folderId, today) as { id: number } | undefined;
  return Boolean(row);
}

function listenXpTodayTotal(childId: string, today: string): number {
  const row = getDb()
    .prepare(
      "SELECT COALESCE(SUM(xp), 0) AS n FROM xp_events WHERE child_id = ? AND kind = 'summary-audio' AND day = ?"
    )
    .get(childId, today) as { n: number };
  return Number(row.n || 0);
}

function progressFor(
  sessionId: string,
  childId: string,
  folderId: string,
  durationSec: number,
  xpGranted: number,
  nowMs: number
): ListenProgress {
  const today = dayKey(nowMs);
  const row = getDb()
    .prepare(
      "SELECT covered_sec, xp_awarded FROM summary_audio_listen_days WHERE child_id = ? AND folder_id = ? AND day = ?"
    )
    .get(childId, folderId, today) as { covered_sec: number; xp_awarded: number } | undefined;
  const coveredSec = Number(row?.covered_sec || 0);
  return {
    sessionId,
    coveredSec: Math.round(coveredSec),
    durationSec: Math.round(durationSec),
    coveragePct: durationSec > 0 ? Math.min(100, Math.round((coveredSec / durationSec) * 100)) : 0,
    xpGranted,
    xpTodayLesson: Number(row?.xp_awarded || 0),
    xpCapToday: listenLessonCapToday(durationSec, heardBeforeToday(childId, folderId, today)),
    xpTodayTotal: listenXpTodayTotal(childId, today),
    completed: durationSec > 0 && coveredSec >= 0.85 * durationSec,
  };
}

/** Open a listening session at the player's current position. */
export function startListenSession(
  childId: string,
  folderId: string,
  args: { positionSec: number; durationSec: number },
  nowMs = Date.now()
): ListenProgress | null {
  ensureSummaryAudioListenSchema();
  const durationSec = resolveDuration(folderId, args.durationSec);
  if (!childId || !folderId || durationSec <= 0) return null;
  const id = crypto.randomUUID();
  const pos = Math.min(Math.max(0, Number(args.positionSec) || 0), durationSec);
  getDb()
    .prepare(
      "INSERT INTO summary_audio_listen_sessions (id, child_id, folder_id, duration_sec, last_pos_sec, last_seen_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    )
    .run(id, childId, folderId, durationSec, pos, nowMs, new Date(nowMs).toISOString());
  return progressFor(id, childId, folderId, durationSec, 0, nowMs);
}

/**
 * One heartbeat: credit the interval since the last accepted position if
 * the wall clock allows it, then grant any newly-entitled XP.
 */
export function heartbeatListenSession(
  childId: string,
  folderId: string,
  args: {
    sessionId: string;
    positionSec: number;
    rate: number;
    muted: boolean;
    volume: number;
  },
  nowMs = Date.now()
): ListenProgress | null {
  ensureSummaryAudioListenSchema();
  const db = getDb();
  const session = db
    .prepare(
      "SELECT id, duration_sec, last_pos_sec, last_seen_at FROM summary_audio_listen_sessions WHERE id = ? AND child_id = ? AND folder_id = ?"
    )
    .get(args.sessionId, childId, folderId) as
    | { id: string; duration_sec: number; last_pos_sec: number; last_seen_at: number }
    | undefined;
  if (!session) return null;
  if (nowMs - Number(session.last_seen_at) > SESSION_MAX_AGE_MS) return null;

  const durationSec = Number(session.duration_sec);
  const pos = Math.min(Math.max(0, Number(args.positionSec) || 0), durationSec);
  const wallSec = (nowMs - Number(session.last_seen_at)) / 1000;
  const interval = creditableListenInterval({
    prevPosSec: Number(session.last_pos_sec),
    posSec: pos,
    wallSec,
    rate: args.rate,
    muted: Boolean(args.muted),
    volume: Number(args.volume),
    durationSec,
  });

  // Always re-anchor to the reported position: after a seek, listening
  // from the new spot counts — the skipped span never does.
  db.prepare("UPDATE summary_audio_listen_sessions SET last_pos_sec = ?, last_seen_at = ? WHERE id = ?").run(
    pos,
    nowMs,
    session.id
  );
  if (!interval) return progressFor(session.id, childId, folderId, durationSec, 0, nowMs);

  const today = dayKey(nowMs);
  const dayRow = db
    .prepare(
      "SELECT intervals_json, xp_awarded FROM summary_audio_listen_days WHERE child_id = ? AND folder_id = ? AND day = ?"
    )
    .get(childId, folderId, today) as { intervals_json: string; xp_awarded: number } | undefined;
  const intervals = mergeListenIntervals([...parseIntervals(dayRow?.intervals_json || "[]"), interval]);
  const coveredSec = listenCoveredSec(intervals);
  const alreadyAwarded = Number(dayRow?.xp_awarded || 0);
  const entitled = listenEntitledXp({
    durationSec,
    coveredSec,
    heardBeforeToday: heardBeforeToday(childId, folderId, today),
  });

  let granted = 0;
  if (entitled > alreadyAwarded) {
    // awardActivityXp enforces the per-kind daily cap (30 listening XP).
    granted = awardActivityXp(
      childId,
      "summary-audio",
      entitled - alreadyAwarded,
      folderId,
      LISTEN_XP_DAILY_CAP
    );
  }
  db.prepare(
    `INSERT INTO summary_audio_listen_days (child_id, folder_id, day, intervals_json, covered_sec, xp_awarded, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(child_id, folder_id, day) DO UPDATE SET
       intervals_json = excluded.intervals_json,
       covered_sec = excluded.covered_sec,
       xp_awarded = excluded.xp_awarded,
       updated_at = excluded.updated_at`
  ).run(
    childId,
    folderId,
    today,
    JSON.stringify(intervals),
    coveredSec,
    alreadyAwarded + granted,
    new Date(nowMs).toISOString()
  );
  return progressFor(session.id, childId, folderId, durationSec, granted, nowMs);
}
