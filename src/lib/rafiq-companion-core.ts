/**
 * Rafiq companion core — pure logic (no React, no DB) so it is unit-testable.
 *
 * 1) Accessory anchoring. Rafiq's three mood illustrations have DIFFERENT
 *    aspect ratios and the head sits in a different place in each one
 *    (measured on the artwork, values below are % of the image box).
 *    The old store pinned emoji with fixed px offsets (-top-4, top-8 …)
 *    around a squashed square <img>, so the cap floated above his head
 *    and drifted with every size. Now the avatar container keeps the
 *    illustration's own aspect ratio and every accessory is a drawn SVG
 *    layer placed by percentage anchors derived from the measured
 *    head/eyes/torso boxes — the fit is identical at 40px (journey),
 *    72px (floating companion) and 144px (store), in dark mode and at
 *    any root font size, because nothing here is in px or rem.
 *
 * 2) Floating companion: where it may appear, what it says, and the
 *    per-child display preference (full / mini / hidden).
 */

import type { StudentThemeId } from "./student-themes";

export type RafiqMood = "thinking" | "happy" | "sad";
/** Selectable companion character per child. Default stays the boy. */
export type RafiqCharacter = "boy" | "girl";
export const RAFIQ_CHARACTERS: Array<{ id: RafiqCharacter; name: string }> = [
  { id: "boy", name: "رفيق" },
  { id: "girl", name: "رفيقة" },
];
export function parseRafiqCharacter(value: unknown): RafiqCharacter {
  return value === "girl" ? "girl" : "boy";
}
export type AccessorySlot = "hat" | "glasses" | "outfit" | "theme";
export type EquippedLook = Partial<Record<AccessorySlot, string>>;

export interface AnchorBox {
  /** centre x, % of container width */
  cx: number;
  /** top edge, % of container height */
  top: number;
  /** width, % of container width */
  width: number;
}

export interface MoodAnchors {
  /** illustration width / height — the avatar box keeps this ratio */
  aspect: number;
  head: AnchorBox & { bottom: number };
  eyes: { cx: number; cy: number; width: number; top: number };
  torso: { cx: number; cy: number; width: number };
  /** forehead line where a hat brim rests, % of container height */
  foreheadY: number;
  /** head tilt, degrees (accessories follow it) */
  tilt: number;
}

/**
 * Measured on assets/رفيق *.png (head incl. hair, eyes, hoodie torso):
 *  happy    1419×1516  head x 1–70,  y 13–75 · eyes x 24–59, y 40–58
 *  thinking 1214×1537  head x 1–90,  y 1–71  · eyes x 29–76, y 32–51
 *  sad      1012×1532  head x 1–98,  y 1–67  · eyes x 31–80, y 42–50
 */
export const RAFIQ_ANCHORS: Record<RafiqMood, MoodAnchors> = {
  happy: {
    aspect: 1419 / 1516,
    head: { cx: 35.5, top: 12.5, width: 69.4, bottom: 75 },
    eyes: { cx: 41.4, cy: 49.2, width: 35.2, top: 40.2 },
    torso: { cx: 40.4, cy: 86, width: 63.2 },
    foreheadY: 30,
    tilt: -7,
  },
  thinking: {
    aspect: 1214 / 1537,
    head: { cx: 45.3, top: 0.8, width: 89, bottom: 71 },
    eyes: { cx: 52, cy: 41.2, width: 47, top: 31.5 },
    torso: { cx: 60, cy: 86, width: 93.5 },
    foreheadY: 21.5,
    tilt: -3,
  },
  sad: {
    aspect: 1012 / 1532,
    head: { cx: 49.5, top: 1, width: 97, bottom: 67 },
    eyes: { cx: 55.2, cy: 45.5, width: 49.5, top: 41.5 },
    torso: { cx: 52, cy: 76, width: 84 },
    foreheadY: 27,
    tilt: 2,
  },
};

/**
 * Measured on assets/رفيقة *.png (800px wide, braids + pink bows):
 *  happy    800×867   head x 3–68,  y 11–71 · eyes x 18–58, y 37–55
 *  thinking 800×1029  head x 3–85,  y 2–64  · eyes x 24–69, y 31–49
 *  sad      800×1200  head x 2–96,  y 2–61  · eyes x 29–75, y 38–49
 * Braids hang beside the torso, so outfit badges sit a little higher /
 * narrower than on the boy to stay on the hoodie chest.
 */
export const RAFIQA_ANCHORS: Record<RafiqMood, MoodAnchors> = {
  happy: {
    aspect: 800 / 867,
    head: { cx: 35.5, top: 11, width: 65, bottom: 71 },
    eyes: { cx: 38, cy: 46, width: 40, top: 37 },
    torso: { cx: 43, cy: 87, width: 56 },
    foreheadY: 27,
    tilt: -6,
  },
  thinking: {
    aspect: 800 / 1029,
    head: { cx: 44, top: 2, width: 82, bottom: 64 },
    eyes: { cx: 46.5, cy: 40, width: 45, top: 31 },
    torso: { cx: 52, cy: 87, width: 80 },
    foreheadY: 21,
    tilt: -3,
  },
  sad: {
    aspect: 800 / 1200,
    head: { cx: 49, top: 2, width: 94, bottom: 61 },
    eyes: { cx: 52, cy: 43.5, width: 46, top: 38 },
    torso: { cx: 50, cy: 79, width: 78 },
    foreheadY: 24,
    tilt: 1,
  },
};

/**
 * Exact % anchors for the original inline SVG characters in cartoon & anime themes
 * (all share viewBox="0 0 240 260", aspect = 240 / 260, head cx=114, eyes cy=116).
 */
export const CARTOON_ANCHORS: Record<RafiqMood, MoodAnchors> = {
  happy: {
    aspect: 240 / 260,
    head: { cx: 47.5, top: 20, width: 52, bottom: 66 },
    eyes: { cx: 47.5, cy: 44.5, width: 31, top: 38.5 },
    torso: { cx: 47.5, cy: 84, width: 52 },
    foreheadY: 30,
    tilt: -3,
  },
  thinking: {
    aspect: 240 / 260,
    head: { cx: 47.5, top: 20, width: 52, bottom: 66 },
    eyes: { cx: 47.5, cy: 44.5, width: 31, top: 38.5 },
    torso: { cx: 47.5, cy: 84, width: 52 },
    foreheadY: 30,
    tilt: -2,
  },
  sad: {
    aspect: 240 / 260,
    head: { cx: 47.5, top: 21, width: 52, bottom: 67 },
    eyes: { cx: 47.5, cy: 45.5, width: 31, top: 39.5 },
    torso: { cx: 47.5, cy: 85, width: 52 },
    foreheadY: 31,
    tilt: 2,
  },
};

export const ANIME_ANCHORS: Record<RafiqMood, MoodAnchors> = {
  happy: {
    aspect: 240 / 260,
    head: { cx: 47.5, top: 19, width: 49, bottom: 65 },
    eyes: { cx: 47.5, cy: 45, width: 30, top: 38.5 },
    torso: { cx: 47.5, cy: 84, width: 48 },
    foreheadY: 29,
    tilt: -2,
  },
  thinking: {
    aspect: 240 / 260,
    head: { cx: 47.5, top: 19, width: 49, bottom: 65 },
    eyes: { cx: 47.5, cy: 45, width: 30, top: 38.5 },
    torso: { cx: 47.5, cy: 84, width: 48 },
    foreheadY: 29,
    tilt: -1,
  },
  sad: {
    aspect: 240 / 260,
    head: { cx: 47.5, top: 20, width: 49, bottom: 66 },
    eyes: { cx: 47.5, cy: 46, width: 30, top: 39.5 },
    torso: { cx: 47.5, cy: 85, width: 48 },
    foreheadY: 30,
    tilt: 2,
  },
};

export function anchorsFor(
  character: RafiqCharacter,
  mood: RafiqMood,
  studentTheme: StudentThemeId = "retro"
): MoodAnchors {
  if (studentTheme === "cartoon") return CARTOON_ANCHORS[mood] ?? CARTOON_ANCHORS.happy;
  if (studentTheme === "anime") return ANIME_ANCHORS[mood] ?? ANIME_ANCHORS.happy;
  return character === "girl" ? RAFIQA_ANCHORS[mood] : RAFIQ_ANCHORS[mood];
}

export interface AccessoryArtSpec {
  slot: AccessorySlot;
  /** SVG viewBox width / height of the drawn layer */
  ratio: number;
  /** drawn width as a multiple of its anchor box width */
  widthFactor: number;
  /**
   * Where the layer grips the body, as a fraction of the layer's own
   * height: hats grip at the brim (near the bottom of the drawing),
   * glasses at their vertical centre, outfit badges at their centre.
   */
  gripY: number;
  /** horizontal nudge of the centre, % of container width */
  offsetX?: number;
  /** extra rotation on top of the head tilt, degrees */
  rotate?: number;
}

/** Every wearable store item, keyed by its store id. Themes are colours. */
export const ACCESSORY_ART: Record<string, AccessoryArtSpec> = {
  "hat-cap": { slot: "hat", ratio: 200 / 132, widthFactor: 1.06, gripY: 0.82 },
  "hat-crown": { slot: "hat", ratio: 200 / 128, widthFactor: 0.8, gripY: 0.92 },
  "hat-grad": { slot: "hat", ratio: 220 / 138, widthFactor: 1.12, gripY: 0.8, rotate: -4 },
  "hat-party": { slot: "hat", ratio: 160 / 196, widthFactor: 0.6, gripY: 0.94, offsetX: 6, rotate: 10 },
  "glasses-cool": { slot: "glasses", ratio: 240 / 88, widthFactor: 1.34, gripY: 0.5 },
  "glasses-star": { slot: "glasses", ratio: 240 / 96, widthFactor: 1.38, gripY: 0.5 },
  "outfit-rocket": { slot: "outfit", ratio: 1, widthFactor: 0.34, gripY: 0.5 },
  "outfit-ball": { slot: "outfit", ratio: 1, widthFactor: 0.34, gripY: 0.5 },
  "outfit-palette": { slot: "outfit", ratio: 1, widthFactor: 0.34, gripY: 0.5 },
};

export interface AccessoryBox {
  /** left edge, % of container width (may be slightly negative for wide hats) */
  left: number;
  /** top edge, % of container height (negative = hat rises above the art) */
  top: number;
  /** width, % of container width */
  width: number;
  /** height, % of container height */
  height: number;
  rotate: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Placement of one accessory on one mood, entirely in % of the avatar
 * box — so it scales losslessly to any rendered size.
 * Returns null for theme colours and unknown ids.
 */
export function accessoryBox(
  itemId: string,
  mood: RafiqMood,
  character: RafiqCharacter = "boy",
  studentTheme: StudentThemeId = "retro"
): AccessoryBox | null {
  const art = ACCESSORY_ART[itemId];
  if (!art) return null;
  const a = anchorsFor(character, mood, studentTheme);
  const anchor =
    art.slot === "hat" ? a.head : art.slot === "glasses" ? a.eyes : a.torso;
  const width = anchor.width * art.widthFactor;
  // % of container height: width% × (containerW/containerH) ÷ artRatio
  const height = (width * a.aspect) / art.ratio;
  const gripLineY =
    art.slot === "hat" ? a.foreheadY : art.slot === "glasses" ? a.eyes.cy : a.torso.cy;
  const cx = anchor.cx + (art.offsetX ?? 0);
  return {
    left: round2(cx - width / 2),
    top: round2(gripLineY - height * art.gripY),
    width: round2(width),
    height: round2(height),
    rotate: a.tilt + (art.rotate ?? 0),
  };
}

/** Theme colours render as a backdrop disc + ring behind Rafiq. */
export const THEME_COLORS: Record<string, string> = {
  "theme-ocean": "#2457A7",
  "theme-forest": "#146B5E",
  "theme-sunset": "#C44A20",
  "theme-grape": "#7A4FB5",
};

// ---------------------------------------------------------- floating companion

export type CompanionMode = "full" | "mini" | "hidden";

export function parseCompanionMode(value: unknown): CompanionMode {
  return value === "mini" || value === "hidden" ? value : "full";
}

/**
 * Screens where the floating Rafiq must NOT appear: login, the parent
 * admin area, timed exams (distraction), and print-first pages.
 * Print output itself is handled with a no-print class on the widget.
 */
const COMPANION_HIDDEN_PREFIXES = [
  "/login",
  "/parent",
  "/exam",
  "/quizzes/print",
  "/worksheet",
  "/certificates",
  "/auto-certificates",
  "/offline",
  "/privacy",
  "/terms",
];

export function shouldShowCompanion(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return !COMPANION_HIDDEN_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
}

export type CompanionContext =
  | "start"
  | "correct"
  | "wrong"
  | "taskDone"
  | "idle"
  | "beforeExam"
  | "store"
  | "journey"
  | "tap";

export const COMPANION_MESSAGES: Record<CompanionContext, string[]> = {
  start: [
    "أهلاً يا بطل! جاهز نذاكر سوا؟ 💪",
    "أنا معاك خطوة بخطوة، يلا بينا! ⭐",
    "يوم جديد ونجوم جديدة مستنياك 🌟",
  ],
  correct: [
    "برافو عليك! إجابة صح 🎉",
    "أيوه كده يا بطل! ⭐",
    "ممتاز! كمّل كده 💪",
    "صح الصح! أنا فخور بيك 🌟",
  ],
  wrong: [
    "ولا يهمك، الغلط بيعلّمنا 💙",
    "قرّبت! جرّب تاني على مهلك 🌱",
    "كل بطل بيغلط وبيتعلم، كمّل 💪",
  ],
  taskDone: [
    "خلّصت المهمة! تستاهل نجمة ⭐",
    "إنجاز جديد يا بطل 🎉",
    "برافو! خطوة كمان لقدام 🚀",
  ],
  idle: [
    "لسه معايا؟ خد نفس وكمّل على مهلك 🌱",
    "أنا مستنيك هنا، لما تجهز كمّل 💙",
    "سؤال صغير كل مرة بيوصّل للهدف ⭐",
  ],
  beforeExam: [
    "قبل الامتحان: راجع على مهلك ونام كويس 🌙",
    "إنت جاهز أكتر ما إنت فاكر، ثق في نفسك 💪",
    "ركّز في سؤال سؤال، وأنا بدعيلك ⭐",
  ],
  store: [
    "اختار لي لبس حلو من المتجر 🛍️",
    "العملات بتزيد مع كل مذاكرة 🪙",
  ],
  journey: [
    "شوف وصلنا لفين في الرحلة 🗺️",
    "كل محطة بتقرّبك من الهدف 🏁",
  ],
  tap: [
    "أنا رفيقك، دايماً جنبك 💙",
    "دوس عليّا وقت ما تحتاج تشجيع ⭐",
    "يلا نكسب نجوم النهارده 🌟",
  ],
};

/** Deterministic pick (seed = counter/timestamp) so tests can pin it. */
export function pickCompanionMessage(context: CompanionContext, seed: number): string {
  const list = COMPANION_MESSAGES[context];
  const i = Math.abs(Math.floor(seed)) % list.length;
  return list[i];
}

/** Route → greeting context (null = stay quiet on arrival). */
export function companionContextForRoute(pathname: string): CompanionContext | null {
  if (pathname === "/store") return "store";
  if (pathname === "/journey" || pathname === "/levels") return "journey";
  if (
    pathname.startsWith("/exam-plan") ||
    pathname.startsWith("/finals-revision") ||
    pathname.startsWith("/midyear-break")
  )
    return "beforeExam";
  if (pathname === "/") return "start";
  return null;
}
