import crypto from "node:crypto";
import {
  contentOwnerIdsForChild,
  getAllChildren,
  getChildById,
  getChildOwnerParentId,
  getDb,
  getHiddenFolderIds,
} from "./db";
import { BADGES } from "./gamification";
import { ensureTimesSchema } from "./times-tables";
import {
  badgeAchievement,
  isUnitEligible,
  MASTERY_LEVEL,
  timesFinalAchievement,
  timesTableAchievement,
  unitAchievement,
  type CertificateAchievement,
  type IssuedCertificate,
} from "./certificates-core";

export type { IssuedCertificate } from "./certificates-core";

let schemaReady = false;

/**
 * Additive only: one issued-certificates table. A row is created lazily the
 * first time an authenticated parent/child views a genuinely earned
 * achievement, and is then stable forever (same id, same earned date) so a
 * reprint is the same certificate. Nothing existing is altered.
 */
export function ensureCertificatesSchema() {
  if (schemaReady) return;
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS issued_certificates (
      id TEXT PRIMARY KEY,
      child_id TEXT NOT NULL,
      achievement_key TEXT NOT NULL,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      emoji TEXT NOT NULL DEFAULT '🏆',
      earned_at TEXT NOT NULL,
      issued_at TEXT NOT NULL,
      UNIQUE(child_id, achievement_key)
    );
    CREATE INDEX IF NOT EXISTS idx_issued_certificates_child
      ON issued_certificates(child_id, earned_at);
  `);
  schemaReady = true;
}

function db() {
  ensureCertificatesSchema();
  ensureTimesSchema();
  return getDb();
}

interface FolderRow {
  id: string;
  parent_id: string | null;
  child_id: string;
  name: string;
  kind: string;
}

/** Unit achievements from word/card mastery (mastery_level >= 3, app-wide). */
function unitAchievements(childId: string): CertificateAchievement[] {
  const d = db();
  const owners = contentOwnerIdsForChild(childId);
  const folders = d
    .prepare(
      `SELECT id, parent_id, child_id, name, kind FROM folders
       WHERE child_id IN (${owners.map(() => "?").join(",")})
       ORDER BY sort_order ASC, created_at ASC`
    )
    .all(...owners) as unknown as FolderRow[];
  const byId = new Map(folders.map((f) => [f.id, f]));
  const childrenOf = new Map<string, string[]>();
  for (const f of folders) {
    if (!f.parent_id) continue;
    const list = childrenOf.get(f.parent_id) || [];
    list.push(f.id);
    childrenOf.set(f.parent_id, list);
  }
  const descendants = (root: string): string[] => {
    const out: string[] = [];
    const seen = new Set<string>();
    const queue = [root];
    while (queue.length) {
      const id = queue.shift()!;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(id);
      for (const c of childrenOf.get(id) || []) queue.push(c);
    }
    return out;
  };
  const subjectNameOf = (folder: FolderRow): string => {
    let cur: FolderRow | undefined = folder;
    for (let i = 0; cur && i < 8; i++) {
      if (cur.kind === "subject") return cur.name;
      cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
    }
    return "";
  };

  const hidden = new Set(getHiddenFolderIds(childId));
  const out: CertificateAchievement[] = [];
  for (const unit of folders) {
    if (unit.kind !== "unit" || hidden.has(unit.id)) continue;
    const ids = descendants(unit.id);
    const ph = ids.map(() => "?").join(",");
    const words = d
      .prepare(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN COALESCE(wp.mastery_level, 0) >= ? THEN 1 ELSE 0 END), 0) AS mastered,
                COALESCE(MAX(CASE WHEN COALESCE(wp.mastery_level, 0) >= ? THEN wp.updated_at END), '') AS last_mastered_at
         FROM vocab_words vw
         LEFT JOIN word_progress wp ON wp.word_id = vw.id AND wp.child_id = ?
         WHERE vw.folder_id IN (${ph})`
      )
      .get(MASTERY_LEVEL, MASTERY_LEVEL, childId, ...ids) as {
      total: number;
      mastered: number;
      last_mastered_at: string;
    };
    const cards = d
      .prepare(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN COALESCE(cp.mastery_level, 0) >= ? THEN 1 ELSE 0 END), 0) AS mastered,
                COALESCE(MAX(CASE WHEN COALESCE(cp.mastery_level, 0) >= ? THEN cp.updated_at END), '') AS last_mastered_at
         FROM study_cards sc
         LEFT JOIN card_progress cp ON cp.card_id = sc.id AND cp.child_id = ?
         WHERE sc.folder_id IN (${ph})`
      )
      .get(MASTERY_LEVEL, MASTERY_LEVEL, childId, ...ids) as {
      total: number;
      mastered: number;
      last_mastered_at: string;
    };
    const total = Number(words.total || 0) + Number(cards.total || 0);
    const mastered = Number(words.mastered || 0) + Number(cards.mastered || 0);
    if (!isUnitEligible(total, mastered)) continue;
    const earnedAt =
      [words.last_mastered_at, cards.last_mastered_at].filter(Boolean).sort().pop() ||
      new Date().toISOString();
    out.push(
      unitAchievement({
        folderId: unit.id,
        unitName: unit.name,
        subjectName: subjectNameOf(unit),
        totalItems: total,
        masteredItems: mastered,
        earnedAt,
      })
    );
  }
  return out;
}

/** Every achievement this child has genuinely earned right now. Read-only. */
export function eligibleAchievements(childId: string): CertificateAchievement[] {
  const d = db();
  const out: CertificateAchievement[] = [...unitAchievements(childId)];

  const tables = d
    .prepare(
      `SELECT table_n, mastered_at, updated_at FROM tt_progress
       WHERE child_id = ? AND mastered = 1 ORDER BY table_n ASC`
    )
    .all(childId) as Array<{ table_n: number; mastered_at: string; updated_at: string }>;
  for (const t of tables) {
    out.push(timesTableAchievement(Number(t.table_n), t.mastered_at || t.updated_at));
  }

  const final = d
    .prepare("SELECT earned_at FROM tt_certificates WHERE child_id = ?")
    .get(childId) as { earned_at: string } | undefined;
  if (final) out.push(timesFinalAchievement(final.earned_at));

  const badgeDefs = new Map(BADGES.map((b) => [b.code, b]));
  const badges = d
    .prepare(
      `SELECT code, MIN(earned_at) AS earned_at FROM child_rewards
       WHERE child_id = ? AND kind = 'badge' GROUP BY code ORDER BY earned_at ASC`
    )
    .all(childId) as Array<{ code: string; earned_at: string }>;
  for (const b of badges) {
    // The times-master badge is the same achievement as the final certificate.
    if (b.code === "times_master" && final) continue;
    const def = badgeDefs.get(b.code);
    if (!def) continue;
    out.push(
      badgeAchievement({
        code: def.code,
        title: def.title,
        desc: def.desc,
        emoji: def.emoji,
        earnedAt: b.earned_at,
      })
    );
  }
  return out;
}

interface IssuedRow {
  id: string;
  child_id: string;
  achievement_key: string;
  kind: string;
  title: string;
  detail: string;
  emoji: string;
  earned_at: string;
  issued_at: string;
}

function toIssued(row: IssuedRow): IssuedCertificate | null {
  const child = getChildById(row.child_id);
  if (!child) return null;
  return {
    id: row.id,
    childId: row.child_id,
    childName: child.name,
    gradeLevel: child.grade_level || "",
    key: row.achievement_key,
    kind: row.kind as IssuedCertificate["kind"],
    title: row.title,
    detail: row.detail,
    emoji: row.emoji,
    earnedAt: row.earned_at,
    issuedAt: row.issued_at,
  };
}

/**
 * Issue (once) and return the child's certificates for currently-earned
 * achievements. Idempotent per child+achievement: repeat calls return the
 * same id and earned date. Achievements that are no longer earned (e.g. a
 * parent reset of times tables) stop being listed; the row is kept so a
 * later reprint after re-earning is handled below.
 */
export function listCertificatesForChild(childId: string): IssuedCertificate[] {
  const d = db();
  const child = getChildById(childId);
  if (!child) return [];
  const eligible = eligibleAchievements(childId);
  const now = new Date().toISOString();
  const insert = d.prepare(
    `INSERT OR IGNORE INTO issued_certificates
       (id, child_id, achievement_key, kind, title, detail, emoji, earned_at, issued_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const a of eligible) {
    insert.run(crypto.randomUUID(), childId, a.key, a.kind, a.title, a.detail, a.emoji, a.earnedAt, now);
  }
  const rows = d
    .prepare("SELECT * FROM issued_certificates WHERE child_id = ?")
    .all(childId) as unknown as IssuedRow[];
  const byKey = new Map(rows.map((r) => [r.achievement_key, r]));
  const out: IssuedCertificate[] = [];
  for (const a of eligible) {
    let row = byKey.get(a.key);
    if (!row) continue;
    // Discrete earn events (table / final / badge) that were revoked by a
    // reset and earned again carry a newer source date than the issuance;
    // refresh the snapshot then. Unit dates never move (reprint stability).
    if (
      a.kind !== "unit" &&
      a.earnedAt > row.issued_at &&
      a.earnedAt !== row.earned_at
    ) {
      d.prepare(
        `UPDATE issued_certificates
         SET title = ?, detail = ?, emoji = ?, earned_at = ?, issued_at = ?
         WHERE id = ?`
      ).run(a.title, a.detail, a.emoji, a.earnedAt, now, row.id);
      row = { ...row, title: a.title, detail: a.detail, emoji: a.emoji, earned_at: a.earnedAt, issued_at: now };
    }
    const issued = toIssued(row);
    if (issued) out.push(issued);
  }
  return out.sort((x, y) => (x.earnedAt < y.earnedAt ? 1 : x.earnedAt > y.earnedAt ? -1 : 0));
}

export function getCertificatesForParent(parentId: string) {
  return {
    children: getAllChildren(parentId).map((child) => ({
      child: {
        id: child.id,
        name: child.name,
        avatar: child.avatar,
        color: child.color,
        grade_level: child.grade_level,
      },
      certificates: listCertificatesForChild(child.id),
    })),
  };
}

export function getCertificatesForChild(childId: string) {
  const child = getChildById(childId);
  return {
    child: child
      ? {
          id: child.id,
          name: child.name,
          avatar: child.avatar,
          color: child.color,
          grade_level: child.grade_level,
        }
      : null,
    certificates: child ? listCertificatesForChild(childId) : [],
  };
}

/**
 * One certificate by its unguessable id, only if it is still earned.
 * Ownership is the caller's job (see canAccessCertificate); unknown or
 * no-longer-earned ids return null so routes can answer a plain 404.
 */
export function getIssuedCertificate(id: string): IssuedCertificate | null {
  const row = db()
    .prepare("SELECT * FROM issued_certificates WHERE id = ?")
    .get(String(id || "")) as unknown as IssuedRow | undefined;
  if (!row) return null;
  const stillEarned = eligibleAchievements(row.child_id).some(
    (a) => a.key === row.achievement_key
  );
  if (!stillEarned) return null;
  return toIssued(row);
}

/** Parent sees only own children; a student sees only their own. */
export function canAccessCertificate(
  cert: Pick<IssuedCertificate, "childId">,
  access: { parentId?: string | null; studentChildId?: string | null }
): boolean {
  if (access.studentChildId) return cert.childId === access.studentChildId;
  if (access.parentId) return getChildOwnerParentId(cert.childId) === access.parentId;
  return false;
}
