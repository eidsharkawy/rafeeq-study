import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getChildOwnerParentId, getDb } from "./db";
import { honorBoard } from "./next-ten";
import { PHONON_MODEL_LABEL, synthesizeBlocksWithPhonon } from "./phonon-tts";
import { toSpokenFusha } from "./spoken-fusha";
import { honorAnnouncerScript } from "./wow-core";

/**
 * Voice honor-board announcer audio — Phonon natural voice ONLY, like the
 * lesson summaries. Generated on demand on the server and cached on disk
 * (`data/honor-voice/<key>.mp3`) under a fingerprint of the exact spoken
 * Fusha text + the Phonon voice label, so a stale robot-voice clip can
 * never be replayed for a changed script. If Phonon is down the result
 * stays "pending" for a later retry — it is NEVER substituted with the
 * ordinary/robot voice.
 */

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS honor_voice_audio (
    cache_key TEXT PRIMARY KEY,
    parent_id TEXT NOT NULL,
    week_from TEXT NOT NULL,
    script TEXT NOT NULL,
    file_name TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT '',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
`;

let schemaReady = false;
function ensureSchema() {
  if (schemaReady) return;
  getDb().exec(SCHEMA_SQL);
  schemaReady = true;
}

export function getHonorVoiceDir(): string {
  const dbPath = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "rafeeq.db");
  const dir = path.join(path.dirname(dbPath), "honor-voice");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Fingerprint binds parent + week + exact spoken text + Phonon voice. */
export function honorVoiceCacheKey(parentId: string, weekFrom: string, spokenText: string): string {
  return crypto
    .createHash("sha1")
    .update(`honor-voice:v2:phonon:${PHONON_MODEL_LABEL}:${parentId}:${weekFrom}:${spokenText}`)
    .digest("hex");
}

export interface HonorVoiceAudioResult {
  state: "ready" | "pending";
  cacheKey: string;
  provider: string;
  script: string;
  weekFrom: string;
  weekTo: string;
  cached: boolean;
  sizeBytes: number;
}

interface AudioRow {
  cache_key: string;
  parent_id: string;
  week_from: string;
  script: string;
  file_name: string;
  provider: string;
  size_bytes: number;
}

declare global {
  var __rafeeqHonorVoiceInflight: Map<string, Promise<HonorVoiceAudioResult>> | undefined;
}

/**
 * Build (or reuse) the Phonon announcer clip for the child's family.
 * Authorization is the caller's job (requireChildAccess).
 */
export async function getOrCreateHonorVoiceAudio(childId: string): Promise<HonorVoiceAudioResult> {
  ensureSchema();
  const parentId = getChildOwnerParentId(childId) || "";
  const board = honorBoard(parentId);
  const script = honorAnnouncerScript(
    board.children.map((c) => ({
      name: c.child.name, answered: c.answered, accuracy: c.accuracy,
      activeDays: c.activeDays, badges: c.badges, streak: c.streak, level: c.level,
      rank: c.rank, weekScore: c.weekScore, female: c.female,
    })),
    board.weekFrom, board.weekTo
  );
  const spokenText = toSpokenFusha(script.replace(/[«»•]/g, " "), "instruction");
  const cacheKey = honorVoiceCacheKey(parentId, board.weekFrom, spokenText);
  const fileName = `${cacheKey}.mp3`;
  const filePath = path.join(getHonorVoiceDir(), fileName);
  const base = { cacheKey, script, weekFrom: board.weekFrom, weekTo: board.weekTo };

  const row = getDb()
    .prepare("SELECT * FROM honor_voice_audio WHERE cache_key = ?")
    .get(cacheKey) as AudioRow | undefined;
  if (
    row && row.provider.startsWith("phonon") &&
    fs.existsSync(filePath) && fs.statSync(filePath).size >= 400
  ) {
    return { ...base, state: "ready", provider: row.provider, cached: true, sizeBytes: fs.statSync(filePath).size };
  }

  const inflight = (globalThis.__rafeeqHonorVoiceInflight ||= new Map());
  const existing = inflight.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<HonorVoiceAudioResult> => {
    const res = await synthesizeBlocksWithPhonon([{ text: spokenText }]);
    if (!res) {
      // Phonon unavailable: stay pending for retry, never a robot voice.
      return { ...base, state: "pending", provider: "", cached: false, sizeBytes: 0 };
    }
    const tmpPath = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, res.buffer);
    fs.renameSync(tmpPath, filePath);
    const provider = `phonon:${res.model}`;
    getDb()
      .prepare(
        `INSERT INTO honor_voice_audio (cache_key, parent_id, week_from, script, file_name, provider, size_bytes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET script = excluded.script, provider = excluded.provider, size_bytes = excluded.size_bytes`
      )
      .run(cacheKey, parentId, board.weekFrom, script, fileName, provider, res.buffer.length, new Date().toISOString());
    return { ...base, state: "ready", provider, cached: false, sizeBytes: res.buffer.length };
  })().finally(() => inflight.delete(cacheKey));
  inflight.set(cacheKey, task);
  return task;
}

/** Cached Phonon clip by key, only for a child of the same family. */
export function getHonorVoiceAudioFile(
  cacheKey: string,
  childId: string
): { filePath: string; sizeBytes: number; provider: string } | null {
  if (!/^[a-f0-9]{40}$/.test(cacheKey)) return null;
  ensureSchema();
  const row = getDb()
    .prepare("SELECT * FROM honor_voice_audio WHERE cache_key = ?")
    .get(cacheKey) as AudioRow | undefined;
  if (!row || !row.provider.startsWith("phonon")) return null;
  if ((getChildOwnerParentId(childId) || "") !== row.parent_id) return null;
  const filePath = path.join(getHonorVoiceDir(), path.basename(row.file_name));
  if (!fs.existsSync(filePath)) return null;
  return { filePath, sizeBytes: fs.statSync(filePath).size, provider: row.provider };
}
