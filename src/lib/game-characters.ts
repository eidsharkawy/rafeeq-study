/**
 * شخصيات المعركة والألعاب القابلة للاختيار لكل طالب (منطق صافٍ بدون DOM).
 */

export type BattleThemeId =
  | "cat-mouse"
  | "knight-dragon"
  | "astronaut-alien"
  | "hero-robot"
  | "explorer-dino";

export interface BattleThemeDef {
  id: BattleThemeId;
  label: string;
  heroNameMale: string;
  heroNameFemale: string;
  villainName: string;
  heroEmoji: string;
  villainEmoji: string;
  skyFrom: string;
  skyTo: string;
  trackColor: string;
  heroColor: string;
  villainColor: string;
}

export const BATTLE_THEMES: BattleThemeDef[] = [
  {
    id: "cat-mouse",
    label: "القط والفأر",
    heroNameMale: "الفأر البطل",
    heroNameFemale: "الفأرة البطلة",
    villainName: "مشرط الشرير",
    heroEmoji: "🐭",
    villainEmoji: "🐱",
    skyFrom: "#FFF9EE",
    skyTo: "#F6EBD8",
    trackColor: "#D8C6A8",
    heroColor: "#146B5E",
    villainColor: "#C93B3B",
  },
  {
    id: "knight-dragon",
    label: "الفارس والتنين",
    heroNameMale: "الفارس الشجاع",
    heroNameFemale: "الفارسة الشجاعة",
    villainName: "تنين اللهب",
    heroEmoji: "⚔️",
    villainEmoji: "🐉",
    skyFrom: "#F2F7FF",
    skyTo: "#E4ECFC",
    trackColor: "#BAC8E4",
    heroColor: "#2457A7",
    villainColor: "#C44A20",
  },
  {
    id: "astronaut-alien",
    label: "رائد الفضاء والفضائي",
    heroNameMale: "رائد الفضاء",
    heroNameFemale: "رائدة الفضاء",
    villainName: "كائن الفضاء",
    heroEmoji: "👩‍🚀",
    villainEmoji: "👾",
    skyFrom: "#EEF2FF",
    skyTo: "#DFE6FF",
    trackColor: "#B3BEE8",
    heroColor: "#2457A7",
    villainColor: "#7A4FB5",
  },
  {
    id: "hero-robot",
    label: "البطل الخارق والروبوت",
    heroNameMale: "البطل الخارق",
    heroNameFemale: "البطلة الخارقة",
    villainName: "الروبوت المشاغب",
    heroEmoji: "🦸",
    villainEmoji: "🤖",
    skyFrom: "#FFF3F0",
    skyTo: "#FCE4DC",
    trackColor: "#E0B9AC",
    heroColor: "#C44A20",
    villainColor: "#4A5568",
  },
  {
    id: "explorer-dino",
    label: "المستكشف والديناصور",
    heroNameMale: "المستكشف",
    heroNameFemale: "المستكشفة",
    villainName: "ديناصور الأدغال",
    heroEmoji: "🧭",
    villainEmoji: "🦖",
    skyFrom: "#EFFBF6",
    skyTo: "#DCF3EA",
    trackColor: "#AED6C6",
    heroColor: "#146B5E",
    villainColor: "#3B7A43",
  },
];

export const DEFAULT_BATTLE_THEME: BattleThemeId = "cat-mouse";
export const BATTLE_THEME_EVENT = "rafeeq-battle-theme-changed";

export function parseBattleTheme(raw: unknown): BattleThemeId {
  const s = typeof raw === "string" ? raw.trim() : "";
  const hit = BATTLE_THEMES.find((t) => t.id === s);
  return hit ? hit.id : DEFAULT_BATTLE_THEME;
}

export function getBattleTheme(id: BattleThemeId | string | null | undefined): BattleThemeDef {
  const parsed = parseBattleTheme(id);
  return BATTLE_THEMES.find((t) => t.id === parsed) || BATTLE_THEMES[0];
}

export function battleThemeStorageKey(childId: string | null | undefined): string {
  return `rafeeq-battle-theme:${childId || "default"}`;
}

/** خلط حتمي نقي مناسب للـ render بدون Math.random(). */
export function shuffleDeterministic<T>(items: readonly T[], seed: string): T[] {
  const out = [...items];
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  for (let i = out.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    h ^= h >>> 13;
    const j = (h >>> 0) % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
