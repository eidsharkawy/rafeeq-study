/**
 * Pure core of the smart exam study plan (خطة مذاكرة ذكية حسب الامتحان):
 * given one subject's units (with weakness evidence) and the study days left
 * before the exam, distribute revision over those days.
 *
 * Rules (same family rules as finals revision):
 * - Study days are Saturday–Thursday; Friday is always off. The caller passes
 *   the actual day keys (built with finals-revision's studyDaysBetween), so
 *   this file stays free of DB/date-library imports and is trivially testable.
 * - Weaker units get more days and bigger sets; every unit is covered at
 *   least once when there are enough days, and units are grouped onto shared
 *   days (weakest first) when there are not.
 * - The last study day before the exam is a light comprehensive day
 *   (مراجعة أخيرة شاملة) whenever there are at least 3 study days.
 */

export interface PlanUnitWeakness {
  unitId: string;
  name: string;
  /** Higher = weaker. 0 when there is no usable evidence. */
  weakness: number;
  /** How much recorded evidence backs the score. */
  evidence: number;
  /** Questions available in the unit. */
  questions: number;
}

/** Below this much evidence a unit is treated as thin and covered evenly. */
export const PLAN_EVIDENCE_MIN = 4;

export interface ExamPlanDayUnit {
  unitId: string;
  name: string;
  weakness: number;
  /** "weak" = aimed at recorded weak topics; "even" = thin data, even coverage. */
  source: "weak" | "even";
}

export interface ExamPlanDay {
  day: string;
  kind: "focus" | "final";
  units: ExamPlanDayUnit[];
  /** Short set size for the day. */
  setSize: number;
  /** Arabic focus label, e.g. "الوحدة الأولى" or "مراجعة أخيرة شاملة". */
  focusLabel: string;
}

const isWeak = (u: PlanUnitWeakness) => u.evidence >= PLAN_EVIDENCE_MIN && u.weakness > 0;

/** Relative weight of a unit when sharing out extra days (weak units weigh more). */
export function planUnitWeight(u: PlanUnitWeakness, maxWeakness: number): number {
  if (!isWeak(u) || maxWeakness <= 0) return 1;
  return 1 + Math.round((3 * u.weakness) / maxWeakness);
}

function toDayUnit(u: PlanUnitWeakness): ExamPlanDayUnit {
  return { unitId: u.unitId, name: u.name, weakness: u.weakness, source: isWeak(u) ? "weak" : "even" };
}

/**
 * Allocate `slots` focus days to units. Every unit gets a day first when
 * slots allow; extra days go to the weakest units (largest-remainder share
 * of the weights). When slots < units, units are grouped weakest-first onto
 * shared days, balancing total weight per day.
 * Returns one unit list per slot, in study order (weakest unit first, repeats
 * spread out instead of back-to-back where possible).
 */
export function allocatePlanDays(units: PlanUnitWeakness[], slots: number): PlanUnitWeakness[][] {
  const usable = units.filter((u) => u.unitId && u.questions > 0);
  if (usable.length === 0 || slots <= 0) return [];
  const sorted = [...usable].sort((a, b) => b.weakness - a.weakness || b.evidence - a.evidence);
  const maxWeakness = Math.max(0, ...usable.map((u) => (isWeak(u) ? u.weakness : 0)));

  if (slots < usable.length) {
    // Group: weakest units first, each onto the currently lightest day.
    const days: PlanUnitWeakness[][] = Array.from({ length: slots }, () => []);
    const load = new Array<number>(slots).fill(0);
    for (const u of sorted) {
      let best = 0;
      for (let i = 1; i < slots; i++) if (load[i] < load[best]) best = i;
      days[best].push(u);
      load[best] += planUnitWeight(u, maxWeakness);
    }
    return days;
  }

  // Day counts: 1 each, extras by weight (largest remainder, weakest wins ties).
  const counts = new Map<string, number>(usable.map((u) => [u.unitId, 1]));
  let extra = slots - usable.length;
  if (extra > 0) {
    const totalWeight = usable.reduce((s, u) => s + planUnitWeight(u, maxWeakness), 0);
    const shares = sorted.map((u) => {
      const exact = (extra * planUnitWeight(u, maxWeakness)) / totalWeight;
      return { u, whole: Math.floor(exact), frac: exact - Math.floor(exact) };
    });
    for (const sh of shares) {
      counts.set(sh.u.unitId, (counts.get(sh.u.unitId) || 0) + sh.whole);
      extra -= sh.whole;
    }
    for (const sh of [...shares].sort((a, b) => b.frac - a.frac)) {
      if (extra <= 0) break;
      counts.set(sh.u.unitId, (counts.get(sh.u.unitId) || 0) + 1);
      extra--;
    }
  }

  // Order the days: smooth weighted round-robin over the counts so the
  // weakest unit starts first and its repeats are spread through the plan.
  const remaining = new Map(counts);
  const credit = new Map<string, number>(usable.map((u) => [u.unitId, 0]));
  const out: PlanUnitWeakness[][] = [];
  for (let slot = 0; slot < slots; slot++) {
    let best: PlanUnitWeakness | null = null;
    for (const u of sorted) {
      if ((remaining.get(u.unitId) || 0) <= 0) continue;
      credit.set(u.unitId, (credit.get(u.unitId) || 0) + (counts.get(u.unitId) || 0));
      if (!best || (credit.get(u.unitId) || 0) > (credit.get(best.unitId) || 0)) best = u;
    }
    if (!best) break;
    credit.set(best.unitId, (credit.get(best.unitId) || 0) - slots);
    remaining.set(best.unitId, (remaining.get(best.unitId) || 0) - 1);
    out.push([best]);
  }
  return out;
}

/**
 * Build the dated schedule. `studyDays` are the Saturday–Thursday day keys
 * available for revision (today up to the day before the exam), ascending.
 */
export function buildExamStudySchedule(units: PlanUnitWeakness[], studyDays: string[]): ExamPlanDay[] {
  const usable = units.filter((u) => u.unitId && u.questions > 0);
  if (usable.length === 0 || studyDays.length === 0) return [];
  const hasFinal = studyDays.length >= 3;
  const focusDays = hasFinal ? studyDays.slice(0, -1) : studyDays;
  const allocated = allocatePlanDays(usable, focusDays.length);
  const maxWeakness = Math.max(0, ...usable.map((u) => (isWeak(u) ? u.weakness : 0)));

  const days: ExamPlanDay[] = focusDays.map((day, i) => {
    const dayUnits = allocated[i] || [];
    const weakDay = dayUnits.some((u) => isWeak(u) && maxWeakness > 0 && u.weakness >= maxWeakness / 2);
    return {
      day,
      kind: "focus" as const,
      units: dayUnits.map(toDayUnit),
      // Weakest units get a slightly bigger set; grouped days stay short.
      setSize: dayUnits.length > 1 ? 12 : weakDay ? 12 : 10,
      focusLabel: dayUnits.map((u) => u.name).join(" + "),
    };
  });

  if (hasFinal) {
    days.push({
      day: studyDays[studyDays.length - 1],
      kind: "final",
      units: [...usable].sort((a, b) => b.weakness - a.weakness).map(toDayUnit),
      setSize: 8,
      focusLabel: "مراجعة أخيرة شاملة",
    });
  }
  return days;
}

/** Calendar days from `today` to `examDate` (0 = exam today, negative = past). */
export function calendarDaysUntil(today: string, examDate: string): number {
  const ms = Date.parse(`${examDate}T12:00:00+03:00`) - Date.parse(`${today}T12:00:00+03:00`);
  return Math.round(ms / (24 * 60 * 60 * 1000));
}

/** Arabic countdown label for the exam date. */
export function examCountdownLabel(today: string, examDate: string): string {
  const n = calendarDaysUntil(today, examDate);
  if (n < 0) return "الامتحان عدى";
  if (n === 0) return "الامتحان النهارده";
  if (n === 1) return "الامتحان بكرة";
  if (n === 2) return "الامتحان بعد بكرة";
  return `الامتحان بعد ${n} يوم`;
}

/** Strict yyyy-mm-dd day key that is a real calendar date. */
export function isValidDayKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T12:00:00+03:00`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) !== "" && value === new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(d);
}
