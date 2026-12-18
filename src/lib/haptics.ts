// اهتزاز خفيف بإحساس تطبيق أصلي عند الإجابة — أندرويد يدعمه من
// المتصفح وغلاف Capacitor، وiOS يتجاهله بهدوء من غير أخطاء.
export type HapticKind = "correct" | "wrong" | "complete" | "tap";

const PATTERNS: Record<HapticKind, number | number[]> = {
  correct: 18,
  wrong: [35, 45, 35],
  complete: [20, 55, 20, 55, 45],
  tap: 8,
};

export function haptic(kind: HapticKind): void {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate(PATTERNS[kind]);
    }
  } catch {
    // الاهتزاز تحسين إحساس بس، عمره ما يعطّل إجابة.
  }
}
