/**
 * App settings, parent session version and AI-usage data access, extracted from db.ts (Wonder audit A7, round 3).
 * db.ts re-exports every function here, so existing imports from
 * "@/lib/db" keep working unchanged. This module must only depend on
 * getDb/types and pure helpers — never on db.ts internals.
 */
import { getDb } from "./db";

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
