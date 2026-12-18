import {
  ageBandForChild,
  firstNameOf,
  resolveAppearance,
  type AgeBand,
  type ChildGender,
  type ResolvedAppearance,
} from "./child-profile-core";
import { getAllChildren, getChildById, getDb } from "./db";

/**
 * Phase 2: the real family in the 3D courtyard.
 *
 * Privacy contract — this is the ONLY student data that reaches the game:
 * first name, gender, coarse age band (small/medium/large), resolved
 * appearance and level. Never the full birth date, username, grade label,
 * parent id or any credential. Siblings come from the same parent account
 * only, and the list is capped so the courtyard stays fast on weak devices.
 */

/** Max sibling characters built in the courtyard (plus player + 2 teachers). */
export const MAX_COURTYARD_SIBLINGS = 8;

export interface GameStudent {
  /** First name only. */
  name: string;
  gender: ChildGender | null;
  ageBand: AgeBand;
  appearance: ResolvedAppearance;
  level: number;
  /** True for the logged-in player themself. */
  isPlayer: boolean;
}

export interface GameFamily {
  player: GameStudent;
  siblings: GameStudent[];
}

function levelForChild(childId: string): number {
  try {
    const row = getDb()
      .prepare("SELECT COALESCE(SUM(xp), 0) AS n FROM xp_events WHERE child_id = ?")
      .get(childId) as { n: number };
    return Math.floor(Math.max(0, Number(row.n || 0)) / 100) + 1;
  } catch {
    return 1;
  }
}

function toGameStudent(
  child: NonNullable<ReturnType<typeof getChildById>>,
  isPlayer: boolean,
  today = new Date()
): GameStudent {
  return {
    name: firstNameOf(child.name),
    gender: child.gender ?? null,
    ageBand: ageBandForChild(child.birth_date, child.grade_level, today),
    appearance: resolveAppearance(child.appearance, child.gender),
    level: levelForChild(child.id),
    isPlayer,
  };
}

/**
 * Player + siblings (same parent account, player excluded, capped).
 * Returns null when the player profile does not exist.
 */
export function gameFamilyForChild(childId: string, today = new Date()): GameFamily | null {
  const player = getChildById(childId);
  if (!player) return null;
  const parentId = player.parent_id || "parent-owner";
  const siblings = getAllChildren(parentId)
    .filter((c) => c.id !== childId)
    .slice(0, MAX_COURTYARD_SIBLINGS)
    .map((c) => toGameStudent(c, false, today));
  return { player: toGameStudent(player, true, today), siblings };
}
