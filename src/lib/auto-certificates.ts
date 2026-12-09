import crypto from "node:crypto";
import { getAllChildren, getChildById, getChildOwnerParentId, getDb } from "./db";
import { ensureEightIdeasSchema } from "./eight-ideas";
import { listCertificatesForChild } from "./certificates";
import { familyWeekStandings } from "./family-challenge";
import {
  addDays,
  competitionWeekKey,
  isFriday,
  isWeekFinished,
} from "./sibling-competition-core";
import {
  familyWeekAchievement,
  isNewDiscovery,
  parentRewardAchievement,
  weeklyGoalAchievement,
  WEEKLY_GOAL_MIN_DAYS,
  type AutoAchievement,
} from "./auto-certificates-core";

/**
 * شهادة إنجاز تلقائية (idea 4) — server side.
 *
 * Discovery + issuance with no manual step: every read syncs the child's
 * genuinely-earned achievements into `auto_certificates` (additive table):
 *   - existing kinds (unit / times table / final / badge) via
 *     listCertificatesForChild, which already issues them idempotently;
 *     their print page stays /certificates/<issuedId>.
 *   - goal kinds (parent reward reached, family-challenge week win,
 *     daily-goal week) snapshotted here; print page /auto-certificates/<id>.
 * A certificate discovered within NEW_CERT_WINDOW_DAYS of being earned is
 * "unseen" (celebration banner); older history is baseline-seen so the
 * first sync does not flood. Rows whose achievement is no longer earned
 * (reset/cancelled) stop being listed, mirroring certificates.ts.
 */

export const AUTO_CERTIFICATES_DDL = `
  CREATE TABLE IF NOT EXISTS auto_certificates (
    id TEXT PRIMARY KEY,
    child_id TEXT NOT NULL,
    achievement_key TEXT NOT NULL,
    source TEXT NOT NULL,
    title TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    emoji TEXT NOT NULL DEFAULT '🏆',
    earned_at TEXT NOT NULL,
    discovered_at TEXT NOT NULL,
    seen_at TEXT,
    issued_certificate_id TEXT,
    UNIQUE(child_id, achievement_key)
  );
  CREATE INDEX IF NOT EXISTS idx_auto_certificates_child
    ON auto_certificates(child_id, earned_at);
`;

let schemaReady = false;
export function ensureAutoCertificatesSchema() {
  if (schemaReady) return;
  ensureEightIdeasSchema(); // parent_rewards
  getDb().exec(AUTO_CERTIFICATES_DDL);
  schemaReady = true;
}
function db() {
  ensureAutoCertificatesSchema();
  return getDb();
}

export interface AutoCertificate {
  id: string;
  childId: string;
  childName: string;
  gradeLevel: string;
  key: string;
  source: string;
  title: string;
  detail: string;
  emoji: string;
  earnedAt: string;
  discoveredAt: string;
  seenAt: string | null;
  isNew: boolean;
  printUrl: string;
}

interface Row {
  id: string;
  child_id: string;
  achievement_key: string;
  source: string;
  title: string;
  detail: string;
  emoji: string;
  earned_at: string;
  discovered_at: string;
  seen_at: string | null;
  issued_certificate_id: string | null;
}

function goalAchievements(childId: string, ms: number): AutoAchievement[] {
  const d = db();
  const out: AutoAchievement[] = [];

  for (const r of d
    .prepare(
      `SELECT id, title, achieved_at, delivered_at, created_at FROM parent_rewards
       WHERE child_id = ? AND status IN ('achieved','delivered') ORDER BY created_at ASC`
    )
    .all(childId) as Array<{
    id: string;
    title: string;
    achieved_at: string | null;
    delivered_at: string | null;
    created_at: string;
  }>) {
    out.push(
      parentRewardAchievement({
        rewardId: r.id,
        rewardTitle: r.title,
        earnedAt: r.achieved_at || r.delivered_at || r.created_at,
      })
    );
  }

  // Daily-goal week: >= WEEKLY_GOAL_MIN_DAYS goal days Sat..Thu in one week.
  const goalDays = (
    d
      .prepare("SELECT DISTINCT day FROM child_rewards WHERE child_id = ? AND kind = 'goal' ORDER BY day ASC")
      .all(childId) as Array<{ day: string }>
  )
    .map((r) => r.day)
    .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day) && !isFriday(day));
  const byWeek = new Map<string, string[]>();
  for (const day of goalDays) {
    const wk = competitionWeekKey(Date.parse(`${day}T12:00:00+03:00`));
    const list = byWeek.get(wk) || [];
    list.push(day);
    byWeek.set(wk, list);
  }
  for (const [weekKey, days] of byWeek) {
    if (days.length < WEEKLY_GOAL_MIN_DAYS) continue;
    out.push(
      weeklyGoalAchievement({
        weekKey,
        goalDays: days.length,
        earnedAt: new Date(`${days[WEEKLY_GOAL_MIN_DAYS - 1]}T12:00:00+03:00`).toISOString(),
      })
    );
  }

  // Family-challenge wins in the last few finished weeks.
  const parentId = getChildOwnerParentId(childId);
  if (parentId) {
    const currentWeek = competitionWeekKey(ms);
    for (let n = 0; n < 5; n++) {
      const weekKey = addDays(currentWeek, -7 * n);
      if (!isWeekFinished(weekKey, ms)) continue;
      const week = familyWeekStandings(parentId, weekKey, ms);
      const mine = week?.standings.find((s) => s.id === childId && s.is_winner);
      if (mine) {
        out.push(
          familyWeekAchievement({
            weekKey,
            score: mine.score,
            earnedAt: new Date(`${addDays(weekKey, 5)}T21:00:00+03:00`).toISOString(), // Thursday evening
          })
        );
      }
    }
  }
  return out;
}

interface Candidate extends AutoAchievement {
  issuedCertificateId: string | null;
}

function currentCandidates(childId: string, ms: number): Candidate[] {
  const existing = listCertificatesForChild(childId).map((c) => ({
    key: c.key,
    source: c.kind,
    title: c.title,
    detail: c.detail,
    emoji: c.emoji,
    earnedAt: c.earnedAt,
    issuedCertificateId: c.id,
  }));
  const goals = goalAchievements(childId, ms).map((a) => ({ ...a, issuedCertificateId: null }));
  const byKey = new Map<string, Candidate>();
  for (const c of [...existing, ...goals]) if (!byKey.has(c.key)) byKey.set(c.key, c);
  return [...byKey.values()];
}

function toPublic(row: Row): AutoCertificate | null {
  const child = getChildById(row.child_id);
  if (!child) return null;
  return {
    id: row.id,
    childId: row.child_id,
    childName: child.name,
    gradeLevel: child.grade_level || "",
    key: row.achievement_key,
    source: row.source,
    title: row.title,
    detail: row.detail,
    emoji: row.emoji,
    earnedAt: row.earned_at,
    discoveredAt: row.discovered_at,
    seenAt: row.seen_at,
    isNew: row.seen_at === null,
    printUrl: row.issued_certificate_id
      ? `/certificates/${row.issued_certificate_id}`
      : `/auto-certificates/${row.id}`,
  };
}

/**
 * Sync + list a child's automatic certificates. Idempotent: repeat calls
 * return the same ids; only genuinely new earns appear as unseen.
 */
export function syncAutoCertificates(childId: string, ms = Date.now()): AutoCertificate[] {
  const child = getChildById(childId);
  if (!child) return [];
  const d = db();
  const candidates = currentCandidates(childId, ms);
  const nowIso = new Date(ms).toISOString();
  const insert = d.prepare(
    `INSERT OR IGNORE INTO auto_certificates
       (id, child_id, achievement_key, source, title, detail, emoji, earned_at, discovered_at, seen_at, issued_certificate_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const c of candidates) {
    insert.run(
      crypto.randomUUID(),
      childId,
      c.key,
      c.source,
      c.title,
      c.detail,
      c.emoji,
      c.earnedAt,
      nowIso,
      isNewDiscovery(c.earnedAt, ms) ? null : nowIso,
      c.issuedCertificateId
    );
  }
  const liveKeys = new Set(candidates.map((c) => c.key));
  const rows = d
    .prepare("SELECT * FROM auto_certificates WHERE child_id = ? ORDER BY earned_at DESC")
    .all(childId) as unknown as Row[];
  return rows
    .filter((r) => liveKeys.has(r.achievement_key))
    .map(toPublic)
    .filter((c): c is AutoCertificate => c !== null);
}

export function getAutoCertificatesForChild(childId: string, ms = Date.now()) {
  const certificates = syncAutoCertificates(childId, ms);
  return { certificates, newCertificates: certificates.filter((c) => c.isNew) };
}

export function getAutoCertificatesForParent(parentId: string, ms = Date.now()) {
  return {
    children: getAllChildren(parentId).map((child) => {
      const { certificates, newCertificates } = getAutoCertificatesForChild(child.id, ms);
      return {
        child: {
          id: child.id,
          name: child.name,
          avatar: child.avatar,
          color: child.color,
          grade_level: child.grade_level,
        },
        certificates,
        newCertificates,
      };
    }),
  };
}

/** Mark the child's unseen certificates as seen (celebration dismissed). */
export function markAutoCertificatesSeen(childId: string, ms = Date.now()): number {
  const res = db()
    .prepare("UPDATE auto_certificates SET seen_at = ? WHERE child_id = ? AND seen_at IS NULL")
    .run(new Date(ms).toISOString(), childId) as { changes: number };
  return Number(res.changes || 0);
}

/**
 * One goal certificate by unguessable id, only while still earned.
 * Ownership is the caller's job (canAccessAutoCertificate); unknown or
 * revoked ids return null so routes answer a plain 404.
 */
export function getAutoCertificate(id: string, ms = Date.now()): AutoCertificate | null {
  const row = db()
    .prepare("SELECT * FROM auto_certificates WHERE id = ?")
    .get(String(id || "")) as unknown as Row | undefined;
  if (!row) return null;
  const live = syncAutoCertificates(row.child_id, ms);
  return live.find((c) => c.id === row.id) ?? null;
}

/** Parent sees only own children; a student sees only their own. */
export function canAccessAutoCertificate(
  cert: Pick<AutoCertificate, "childId">,
  access: { parentId?: string | null; studentChildId?: string | null }
): boolean {
  if (access.studentChildId) return cert.childId === access.studentChildId;
  if (access.parentId) return getChildOwnerParentId(cert.childId) === access.parentId;
  return false;
}
