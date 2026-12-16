/** All "day" bookkeeping (streaks, daily goals, reports) uses the family's local day in Riyadh. */
export const APP_TIME_ZONE = "Asia/Riyadh";

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE });

export function dayKey(date: Date | number = new Date()): string {
  return dayFmt.format(typeof date === "number" ? new Date(date) : date);
}

export function dayKeyDaysAgo(days: number, from: Date = new Date()): string {
  return dayKey(new Date(from.getTime() - days * 24 * 60 * 60 * 1000));
}

/** Riyadh is UTC+3 all year (no DST), so the end of the local day is easy to compute. */
export function endOfTodayIso(): string {
  const today = dayKey();
  return new Date(`${today}T23:59:59.999+03:00`).toISOString();
}

const arabicDateFmt = new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: APP_TIME_ZONE,
});

/**
 * Format an ISO timestamp in Arabic using Western digits (e.g. "16 ديسمبر 2026")
 * in Riyadh time so digits render crisply across Arabic fonts without bidi/glyph
 * garbling when wrapped in a <bdi dir="rtl"> element.
 */
export function formatArabicDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return arabicDateFmt.format(d);
}
