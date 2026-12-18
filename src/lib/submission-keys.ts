/**
 * Idempotency ledger for finish-style submissions (Wonder audit B6).
 *
 * Problem: exam submits and review finishes award XP/stars, so a request
 * that succeeded on the server but whose response was lost (page closed,
 * connection dropped, offline-outbox replay) must never award twice — and
 * must never be lost either. The client generates one UUID per attempt
 * (kept in sessionStorage so a retry of the SAME attempt reuses it) and
 * sends it as `submission_key`. The first execution stores its result;
 * any replay with the same key returns the stored result untouched.
 *
 * Endpoints without a key keep their previous behaviour (no dedupe), so
 * older clients never break.
 */
import { getDb } from "./db";

export function normalizeSubmissionKey(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const key = raw.trim();
  return /^[A-Za-z0-9-]{8,80}$/.test(key) ? key : "";
}

/** Stored result for a previous execution of this key, or null when unseen. */
export function previousSubmissionResult<T>(childId: string, kind: string, key: string): T | null {
  if (!key) return null;
  const row = getDb()
    .prepare("SELECT result_json FROM submission_keys WHERE child_id = ? AND kind = ? AND submission_key = ?")
    .get(childId, kind, key) as { result_json: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.result_json) as T;
  } catch {
    return null;
  }
}

/** Record the result of the first execution. A racing duplicate insert is ignored. */
export function storeSubmissionResult(childId: string, kind: string, key: string, result: unknown): void {
  if (!key) return;
  getDb()
    .prepare(
      "INSERT OR IGNORE INTO submission_keys (child_id, kind, submission_key, result_json, created_at) VALUES (?, ?, ?, ?, ?)"
    )
    .run(childId, kind, key, JSON.stringify(result ?? {}), new Date().toISOString());
}
