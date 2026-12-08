/**
 * Levels map (phase 4): a drawn path of stations for the child.
 *
 * Pure logic, no DB access. Stations are the child's real XP levels —
 * the same formula the gamification summary already uses
 * (level = floor(xpTotal / 100) + 1) — so nothing here invents progress:
 * a station is "done" only when the child has really earned the XP past
 * it, "current" is where Rafiq stands, and later stations stay locked
 * until their XP threshold is really reached. Every unlocked station
 * links to a real activity page.
 */

export const XP_PER_LEVEL = 100;

export type StationState = "done" | "current" | "locked";

export interface LevelStation {
  /** 1-based level number. */
  level: number;
  /** Short activity name shown on the station. */
  activityLabel: string;
  emoji: string;
  /** Real activity page this station opens. */
  href: string;
  /** XP needed to reach (unlock) this station. */
  requiredXp: number;
  state: StationState;
  /** XP still missing to unlock (0 when already unlocked). */
  xpToUnlock: number;
}

interface Activity {
  label: string;
  emoji: string;
  href: string;
}

const STANDARD_ACTIVITIES: Activity[] = [
  { label: "مراجعة اليوم", emoji: "🗓️", href: "/daily-review" },
  { label: "الكلمات الصعبة", emoji: "💪", href: "/weak-words" },
  { label: "جدول الضرب", emoji: "✖️", href: "/times-tables" },
  { label: "اختبارات", emoji: "📝", href: "/quizzes" },
  { label: "تحديات الإخوات", emoji: "⚔️", href: "/challenges" },
  { label: "امتحان تجريبي", emoji: "🎯", href: "/exam" },
  { label: "حل الواجب", emoji: "📚", href: "/homework" },
  { label: "المكتبة", emoji: "🏛️", href: "/library" },
];

const KG_ACTIVITIES: Activity[] = [
  { label: "عالم الألعاب", emoji: "🎮", href: "/kg" },
  { label: "سبورة الكتابة", emoji: "✏️", href: "/kg/write" },
  { label: "حل الواجب", emoji: "📚", href: "/homework" },
  { label: "اختبارات", emoji: "⭐", href: "/quizzes" },
];

/** The child's current level for a real XP total (matches gamification summary). */
export function levelFromXp(xpTotal: number): number {
  const xp = Math.max(0, Math.floor(Number(xpTotal) || 0));
  return Math.floor(xp / XP_PER_LEVEL) + 1;
}

/** XP earned inside the current level (0..99) and XP left to the next one. */
export function levelProgress(xpTotal: number): { intoLevel: number; toNextLevel: number } {
  const xp = Math.max(0, Math.floor(Number(xpTotal) || 0));
  const intoLevel = xp % XP_PER_LEVEL;
  return { intoLevel, toNextLevel: XP_PER_LEVEL - intoLevel };
}

export function buildLevelStations(input: {
  xpTotal: number;
  isKg?: boolean;
  /** Hide the times-tables station for grades that don't do it. */
  showTimesTables?: boolean;
  /** Always show at least this many stations (default 12). */
  minStations?: number;
}): LevelStation[] {
  const xp = Math.max(0, Math.floor(Number(input.xpTotal) || 0));
  const currentLevel = levelFromXp(xp);
  const activities = input.isKg
    ? KG_ACTIVITIES
    : STANDARD_ACTIVITIES.filter((a) => input.showTimesTables !== false || a.href !== "/times-tables");
  // Always keep the current station plus a few locked ones ahead in view.
  const count = Math.max(input.minStations ?? 12, currentLevel + 3);
  const stations: LevelStation[] = [];
  for (let level = 1; level <= count; level++) {
    const activity = activities[(level - 1) % activities.length];
    const requiredXp = (level - 1) * XP_PER_LEVEL;
    stations.push({
      level,
      activityLabel: activity.label,
      emoji: activity.emoji,
      href: activity.href,
      requiredXp,
      state: level < currentLevel ? "done" : level === currentLevel ? "current" : "locked",
      xpToUnlock: Math.max(0, requiredXp - xp),
    });
  }
  return stations;
}

/** The slice of the path shown on the home card: a little behind, more ahead. */
export function homeStationWindow(stations: LevelStation[], behind = 2, ahead = 4): LevelStation[] {
  const currentIdx = stations.findIndex((s) => s.state === "current");
  if (currentIdx < 0) return stations.slice(0, behind + ahead + 1);
  const start = Math.max(0, currentIdx - behind);
  return stations.slice(start, currentIdx + ahead + 1);
}
