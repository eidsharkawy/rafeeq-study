import fs from "node:fs";
import path from "node:path";
import { getDb } from "./db";
import { synthesizeWithEdgeTts } from "./edge-tts";
import { getElevenLabsLongModel, getElevenLabsVoice, hasElevenLabsKeys, synthesizeWithElevenLabs } from "./elevenlabs";
import { hasOpenAiTtsKeys, synthesizeBlocksWithOpenAiTts } from "./openai-tts";
import { hasPhononConfig, synthesizeBlocksWithPhonon } from "./phonon-tts";
import { getFinalsPlanView } from "./finals-revision";
import { getSmartDashboard } from "./parent-smart-dashboard";
import { prepareEgyptianSpeechText } from "./tts-core";
import { isSpokenFushaEnabled, toSpokenFusha } from "./spoken-fusha";
import {
  VOICE_REPORT_EDGE_RATE,
  VOICE_REPORT_EDGE_VOICE,
  buildVoiceReportScript,
  synthesizeWithFallback,
  voiceReportCacheKey,
  type TtsProvider,
  type VoiceReportExtras,
} from "./voice-report-core";
import { getChildWeeklyReport, resolveWeek, type WeekRange } from "./weekly-parent-report";

/**
 * Voice parent report (تقرير صوتي لولي الأمر) — server side.
 *
 * On-demand only: nothing is generated until a parent presses play. Audio is
 * cached on disk next to the DB (`data/voice-reports/<key>.mp3`) with one
 * additive index table keyed by child + week + script hash, so replaying the
 * same report never regenerates or re-pays. TTS order: Phonon local
 * service first (Arabic script), then OpenAI, free Edge neural
 * (ar-EG-SalmaNeural), ElevenLabs fallback.
 * If every provider fails the caller gets an honest error — never fake audio.
 */

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS voice_report_audio (
    cache_key TEXT PRIMARY KEY,
    child_id TEXT NOT NULL,
    week_from TEXT NOT NULL,
    script TEXT NOT NULL,
    file_name TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT '',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_voice_report_child_week ON voice_report_audio(child_id, week_from);
`;

let schemaReady = false;
function ensureSchema() {
  if (schemaReady) return;
  getDb().exec(SCHEMA_SQL);
  schemaReady = true;
}

export function getVoiceReportDir(): string {
  const dbPath = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "rafeeq.db");
  const dir = path.join(path.dirname(dbPath), "voice-reports");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export interface VoiceReportResult {
  cacheKey: string;
  childId: string;
  childName: string;
  week: WeekRange;
  script: string;
  provider: string;
  cached: boolean;
  sizeBytes: number;
}

interface AudioRow {
  cache_key: string;
  child_id: string;
  week_from: string;
  script: string;
  file_name: string;
  provider: string;
  size_bytes: number;
}

function extrasFor(childId: string): VoiceReportExtras {
  const extras: VoiceReportExtras = {};
  try {
    const smart = getSmartDashboard(childId);
    if (smart) {
      extras.weakWords = smart.weakWords.slice(0, 3).map((w) => w.word);
      extras.weakTables = smart.times.weakTables.slice(0, 2).map((t) => t.table);
      extras.mockExams = smart.activity.mockExams;
      extras.xp = smart.activity.xp;
    }
  } catch {
    // smart dashboard is enrichment only; the weekly report still stands
  }
  try {
    const plan = getFinalsPlanView(childId);
    if (plan) {
      const next = plan.days.find((d) => d.status !== "done");
      extras.finals = {
        enabled: plan.enabled,
        doneDays: plan.days.filter((d) => d.status === "done").length,
        totalDays: plan.days.length,
        nextSubject: next?.subjectName || null,
      };
    }
  } catch {
    // no finals plan / schema yet: script simply omits it
  }
  return extras;
}

function defaultProviders(): TtsProvider[] {
  const providers: TtsProvider[] = [];
  if (hasPhononConfig()) {
    providers.push({
      name: "phonon",
      synthesize: async (text) => {
        const res = await synthesizeBlocksWithPhonon([{ text }]);
        return res?.buffer ?? null;
      },
    });
  }
  if (hasOpenAiTtsKeys()) {
    providers.push({
      name: "openai-tts",
      synthesize: async (text) => {
        const res = await synthesizeBlocksWithOpenAiTts([{ text, role: "ar" }], {
          timeoutMs: 60_000,
        });
        return res?.buffer ?? null;
      },
    });
  }
  providers.push(
    {
      name: "edge-neural",
      synthesize: (text) =>
        synthesizeWithEdgeTts({ text, voice: VOICE_REPORT_EDGE_VOICE, rate: VOICE_REPORT_EDGE_RATE, timeoutMs: 60_000 }),
    },
    {
      name: "elevenlabs",
      synthesize: async (text) => {
        if (!hasElevenLabsKeys()) return null;
        const res = await synthesizeWithElevenLabs({
          text,
          voiceId: getElevenLabsVoice("ar"),
          modelId: getElevenLabsLongModel(),
          languageCode: "ar",
          timeoutMs: 60_000,
        });
        return res?.buffer ?? null;
      },
    }
  );
  return providers;
}

declare global {
  var __rafeeqVoiceReportInflight: Map<string, Promise<VoiceReportResult | null>> | undefined;
}

/**
 * Build (or reuse) the spoken weekly report for one child. Returns null when
 * the child does not exist or every TTS provider failed. Authorization is the
 * caller's job (requireParentOwnsChild) — this never runs unauthenticated.
 */
export async function getOrCreateVoiceReport(
  childId: string,
  weekParam?: string | null,
  providers: TtsProvider[] = defaultProviders()
): Promise<VoiceReportResult | null> {
  ensureSchema();
  const week = resolveWeek(weekParam);
  const report = getChildWeeklyReport(childId, week);
  if (!report) return null;
  const script = buildVoiceReportScript(report, extrasFor(childId));
  const cacheKey = voiceReportCacheKey(childId, week.from, script);
  const fileName = `${cacheKey}.mp3`;
  const filePath = path.join(getVoiceReportDir(), fileName);

  const row = getDb()
    .prepare("SELECT * FROM voice_report_audio WHERE cache_key = ?")
    .get(cacheKey) as AudioRow | undefined;
  if (row && fs.existsSync(filePath) && fs.statSync(filePath).size >= 400) {
    return {
      cacheKey,
      childId,
      childName: report.child.name,
      week,
      script: row.script,
      provider: row.provider,
      cached: true,
      sizeBytes: Number(row.size_bytes) || fs.statSync(filePath).size,
    };
  }

  const inflight = (globalThis.__rafeeqVoiceReportInflight ||= new Map());
  const existing = inflight.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<VoiceReportResult | null> => {
    const cleanedScript = script.replace(/[«»•]/g, " ");
    const speechText = isSpokenFushaEnabled()
      ? toSpokenFusha(cleanedScript, "instruction")
      : prepareEgyptianSpeechText(cleanedScript);
    if (!speechText) return null;
    const outcome = await synthesizeWithFallback(speechText, providers);
    if (!outcome) return null;
    const tmpPath = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, outcome.buffer);
    fs.renameSync(tmpPath, filePath);
    getDb()
      .prepare(
        `INSERT INTO voice_report_audio (cache_key, child_id, week_from, script, file_name, provider, size_bytes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET script = excluded.script, provider = excluded.provider, size_bytes = excluded.size_bytes`
      )
      .run(cacheKey, childId, week.from, script, fileName, outcome.provider, outcome.buffer.length, new Date().toISOString());
    return {
      cacheKey,
      childId,
      childName: report.child.name,
      week,
      script,
      provider: outcome.provider,
      cached: false,
      sizeBytes: outcome.buffer.length,
    };
  })().finally(() => inflight.delete(cacheKey));
  inflight.set(cacheKey, task);
  return task;
}

/** Cached audio row by key (for the audio route's ownership re-check). */
export function getVoiceReportAudioRow(cacheKey: string): { childId: string; filePath: string; sizeBytes: number } | null {
  if (!/^[a-f0-9]{40}$/.test(cacheKey)) return null;
  ensureSchema();
  const row = getDb()
    .prepare("SELECT * FROM voice_report_audio WHERE cache_key = ?")
    .get(cacheKey) as AudioRow | undefined;
  if (!row) return null;
  const filePath = path.join(getVoiceReportDir(), path.basename(row.file_name));
  if (!fs.existsSync(filePath)) return null;
  return { childId: row.child_id, filePath, sizeBytes: fs.statSync(filePath).size };
}
