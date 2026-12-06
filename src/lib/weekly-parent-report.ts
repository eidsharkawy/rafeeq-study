import { dayKey } from "./dates";
import { getAllChildren, getChildById, getDb } from "./db";
import { getKgWeeklyStats, type KgWeeklyStats } from "./kg";
import { getQuizResultsBetween, type WeeklyQuizResult } from "./parent-quizzes";
import { getScienceLabWeeklyStats, type ScienceLabWeeklyStats } from "./science-lab";
import { getWeeklyPlanStats, type WeeklyPlanStats } from "./study-plan";
import { ensureTimesSchema } from "./times-tables";

/**
 * Weekly parent report, per child, for a Saturday-to-Friday week (the family studies Saturday to Thursday).
 * Subject = the subject folder above the practiced lesson in the shared grade library. Accuracy comes from
 * the scores of finished practice sessions; mastered items come from word attempts, card progress and times tables.
 */

export interface WeekRange {
  from: string;
  to: string;
  weekEnd: string;
  isCurrent: boolean;
  label: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const AR_DAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

function shiftDay(day: string, n: number): string {
  return dayKey(Date.parse(`${day}T12:00:00+03:00`) + n * DAY_MS);
}

function weekdayIndex(day: string): number {
  // 12:00 Riyadh is 09:00 UTC the same date, so the UTC weekday is the Riyadh weekday
  return new Date(`${day}T12:00:00+03:00`).getUTCDay();
}

export function arabicDayName(day: string): string {
  return AR_DAYS[weekdayIndex(day)];
}

function dayStartIso(day: string): string {
  return new Date(`${day}T00:00:00+03:00`).toISOString();
}

/** week: "current" (default), "last", or any YYYY-MM-DD inside the wanted week. */
export function resolveWeek(week?: string | null, now: Date = new Date()): WeekRange {
  const today = dayKey(now);
  const daysSinceSaturday = (weekdayIndex(today) + 1) % 7;
  let anchorSat = shiftDay(today, -daysSinceSaturday);
  if (week === "last") anchorSat = shiftDay(anchorSat, -7);
  else if (week && /^\d{4}-\d{2}-\d{2}$/.test(week)) {
    const d = week > today ? today : week;
    anchorSat = shiftDay(d, -((weekdayIndex(d) + 1) % 7));
  }
  const weekEnd = shiftDay(anchorSat, 6);
  const to = weekEnd > today ? today : weekEnd;
  return {
    from: anchorSat,
    to,
    weekEnd,
    isCurrent: weekEnd >= today,
    label: `من ${arabicDayName(anchorSat)} ${anchorSat} إلى ${arabicDayName(to)} ${to}`,
  };
}

interface FolderRow {
  id: string;
  parent_id: string | null;
  kind: string;
  name: string;
  subject_type: string;
}

class FolderIndex {
  private map = new Map<string, FolderRow>();
  constructor() {
    const rows = getDb().prepare("SELECT id, parent_id, kind, name, subject_type FROM folders").all() as unknown as FolderRow[];
    for (const r of rows) this.map.set(r.id, r);
  }
  subjectOf(folderId: string | null): { id: string; name: string; type: string } | null {
    let cur = folderId ? this.map.get(folderId) : undefined;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (cur.kind === "subject") return { id: cur.id, name: cur.name, type: cur.subject_type };
      cur = cur.parent_id ? this.map.get(cur.parent_id) : undefined;
    }
    const f = folderId ? this.map.get(folderId) : undefined;
    return f ? { id: f.id, name: f.name, type: f.subject_type } : null;
  }
  unitOf(folderId: string | null): FolderRow | null {
    const f = folderId ? this.map.get(folderId) : undefined;
    return f && f.kind === "unit" ? f : null;
  }
  name(folderId: string): string {
    return this.map.get(folderId)?.name || "";
  }
}

export interface SubjectWeek {
  key: string;
  name: string;
  subjectType: string;
  minutes: number;
  sessions: number;
  accuracy: number | null;
  correct: number;
  total: number;
  wordAttempts: number;
  wordAccuracy: number | null;
  activeDays: number;
}

export interface WeakUnit {
  folderId: string;
  unit: string;
  subject: string;
  accuracy: number;
  sessions: number;
  questions: number;
  weak: boolean;
}

export interface ReviewItem {
  type: "unit" | "words" | "subject" | "times" | "general";
  text: string;
  folderId?: string;
}

export interface ChildWeeklyReport {
  child: { id: string; name: string; avatar: string; gradeLevel: string };
  week: WeekRange;
  totals: {
    minutes: number;
    sessions: number;
    activeDays: number;
    accuracy: number | null;
    previousMinutes: number;
    previousSessions: number;
    previousAccuracy: number | null;
  };
  daily: Array<{ day: string; weekday: string; minutes: number; sessions: number; future: boolean }>;
  subjects: SubjectWeek[];
  weakestUnits: WeakUnit[];
  mastered: {
    words: number;
    cards: number;
    timesTables: number[];
    wordSamples: Array<{ word: string; meaning: string; subject: string }>;
    bySubject: Array<{ subject: string; words: number; cards: number }>;
  };
  recommendedReview: ReviewItem[];
  /** Quizzes made by a parent that the child finished this week. */
  parentQuizzes: WeeklyQuizResult[];
  /** completion of the daily study plan (جدول المذاكرة); null when the child has no plan */
  studyPlan: WeeklyPlanStats | null;
  /** KG1/KG2 units & activities progress; null for non-KG or unseeded DB */
  kg: KgWeeklyStats | null;
  /** Science Lab experiments progress; null when child has no lab activity */
  scienceLab: ScienceLabWeeklyStats | null;
  digest: string;
}

function pct(a: number, b: number): number | null {
  return b > 0 ? Math.round((a / b) * 100) : null;
}

interface SessionRow {
  folder_id: string | null;
  mode: string;
  score: number;
  total: number;
  duration_sec: number;
  created_at: string;
}

function sessionsBetween(childId: string, fromDay: string, toDay: string): SessionRow[] {
  return getDb()
    .prepare(
      `SELECT folder_id, mode, score, total, duration_sec, created_at FROM practice_sessions
       WHERE child_id = ? AND created_at >= ? AND created_at < ?`
    )
    .all(childId, dayStartIso(fromDay), dayStartIso(shiftDay(toDay, 1))) as unknown as SessionRow[];
}

function totalsFor(rows: SessionRow[]) {
  let secs = 0;
  let score = 0;
  let total = 0;
  for (const r of rows) {
    secs += Number(r.duration_sec || 0);
    score += Number(r.score || 0);
    total += Number(r.total || 0);
  }
  return { minutes: Math.round(secs / 60), sessions: rows.length, accuracy: pct(score, total) };
}

export function getChildWeeklyReport(childId: string, week: WeekRange): ChildWeeklyReport | null {
  const child = getChildById(childId);
  if (!child) return null;
  const db = getDb();
  ensureTimesSchema();
  const folders = new FolderIndex();
  const startIso = dayStartIso(week.from);
  const endIso = dayStartIso(shiftDay(week.to, 1));

  const sessions = sessionsBetween(childId, week.from, week.to);
  const prevFrom = shiftDay(week.from, -7);
  const prevTo = shiftDay(week.from, -1);
  const prevSessions = sessionsBetween(childId, prevFrom, prevTo);

  // --- subjects
  const subj = new Map<string, SubjectWeek & { days: Set<string> }>();
  const subjectEntry = (id: string, name: string, type: string) => {
    let e = subj.get(id);
    if (!e) {
      e = {
        key: id,
        name,
        subjectType: type,
        minutes: 0,
        sessions: 0,
        accuracy: null,
        correct: 0,
        total: 0,
        wordAttempts: 0,
        wordAccuracy: null,
        activeDays: 0,
        days: new Set(),
      };
      subj.set(id, e);
    }
    return e;
  };
  const unitAgg = new Map<string, { folderId: string; unit: string; subject: string; score: number; total: number; sessions: number }>();
  const dailyMap = new Map<string, { minutes: number; sessions: number }>();
  let totalSecs = 0;

  for (const s of sessions) {
    const day = dayKey(Date.parse(s.created_at));
    const dm = dailyMap.get(day) || { minutes: 0, sessions: 0 };
    dm.sessions += 1;
    dm.minutes += Number(s.duration_sec || 0) / 60;
    dailyMap.set(day, dm);
    totalSecs += Number(s.duration_sec || 0);

    const sub = folders.subjectOf(s.folder_id);
    const e = sub ? subjectEntry(sub.id, sub.name, sub.type) : subjectEntry("none", "تدريب عام", "other");
    e.sessions += 1;
    e.minutes += Number(s.duration_sec || 0) / 60;
    e.correct += Number(s.score || 0);
    e.total += Number(s.total || 0);
    e.days.add(day);

    const unit = folders.unitOf(s.folder_id);
    if (unit && Number(s.total || 0) > 0) {
      const u = unitAgg.get(unit.id) || { folderId: unit.id, unit: unit.name, subject: sub?.name || "", score: 0, total: 0, sessions: 0 };
      u.score += Number(s.score || 0);
      u.total += Number(s.total || 0);
      u.sessions += 1;
      unitAgg.set(unit.id, u);
    }
  }

  // word attempts (accuracy of single words, and words mastered this week)
  const attempts = db
    .prepare(
      `SELECT a.word_id, a.correct, a.mastery_before, a.mastery_after, a.day, w.folder_id, w.word, w.meaning_ar
       FROM word_attempts a LEFT JOIN vocab_words w ON w.id = a.word_id
       WHERE a.child_id = ? AND a.day >= ? AND a.day <= ?`
    )
    .all(childId, week.from, week.to) as Array<{
    word_id: string;
    correct: number;
    mastery_before: number;
    mastery_after: number;
    day: string;
    folder_id: string | null;
    word: string | null;
    meaning_ar: string | null;
  }>;
  const wordsMastered = new Map<string, { word: string; meaning: string; subject: string }>();
  const masteredBySubject = new Map<string, { subject: string; words: number; cards: number }>();
  const bumpMastered = (subject: string, kind: "words" | "cards") => {
    const m = masteredBySubject.get(subject) || { subject, words: 0, cards: 0 };
    m[kind] += 1;
    masteredBySubject.set(subject, m);
  };
  const attemptDays = new Set<string>();
  for (const a of attempts) {
    attemptDays.add(a.day);
    const sub = folders.subjectOf(a.folder_id);
    if (sub) {
      const e = subjectEntry(sub.id, sub.name, sub.type);
      e.wordAttempts += 1;
      e.wordAccuracy = null; // computed below
      e.days.add(a.day);
      (e as unknown as { wordCorrect?: number }).wordCorrect = ((e as unknown as { wordCorrect?: number }).wordCorrect || 0) + Number(a.correct || 0);
    }
    if (Number(a.mastery_before) < 3 && Number(a.mastery_after) >= 3 && !wordsMastered.has(a.word_id)) {
      wordsMastered.set(a.word_id, { word: a.word || "", meaning: a.meaning_ar || "", subject: sub?.name || "" });
      bumpMastered(sub?.name || "أخرى", "words");
    }
  }
  for (const e of subj.values()) {
    const wc = (e as unknown as { wordCorrect?: number }).wordCorrect || 0;
    e.wordAccuracy = pct(wc, e.wordAttempts);
    e.accuracy = e.total > 0 ? pct(e.correct, e.total) : e.wordAccuracy;
    e.minutes = Math.round(e.minutes);
    e.activeDays = e.days.size;
  }

  // cards reaching mastery this week
  const cardRows = db
    .prepare(
      `SELECT c.folder_id FROM card_progress p JOIN study_cards c ON c.id = p.card_id
       WHERE p.child_id = ? AND p.mastery_level >= 3 AND p.updated_at >= ? AND p.updated_at < ?`
    )
    .all(childId, startIso, endIso) as Array<{ folder_id: string }>;
  for (const c of cardRows) bumpMastered(folders.subjectOf(c.folder_id)?.name || "أخرى", "cards");

  // times tables
  const masteredTables = (
    db
      .prepare("SELECT table_n FROM tt_progress WHERE child_id = ? AND mastered = 1 AND mastered_at >= ? AND mastered_at < ? ORDER BY table_n")
      .all(childId, startIso, endIso) as Array<{ table_n: number }>
  ).map((r) => Number(r.table_n));
  const tt = db
    .prepare("SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS total, COALESCE(SUM(correct),0) AS correct, COALESCE(SUM(total * avg_ms),0) AS ms FROM tt_tests WHERE child_id = ? AND created_at >= ? AND created_at < ?")
    .get(childId, startIso, endIso) as { n: number; total: number; correct: number; ms: number };
  const ttDays = (
    db.prepare("SELECT created_at FROM tt_tests WHERE child_id = ? AND created_at >= ? AND created_at < ?").all(childId, startIso, endIso) as Array<{ created_at: string }>
  ).map((r) => dayKey(Date.parse(r.created_at)));
  if (Number(tt.n) > 0 || masteredTables.length > 0) {
    const e = subjectEntry("times-tables", "جدول الضرب", "math");
    e.sessions += Number(tt.n);
    e.correct += Number(tt.correct);
    e.total += Number(tt.total);
    e.minutes += Math.round(Number(tt.ms) / 60000);
    for (const d of ttDays) e.days.add(d);
    e.accuracy = pct(e.correct, e.total);
    e.activeDays = e.days.size;
    totalSecs += Number(tt.ms) / 1000;
    for (const t of ttDays) {
      const dm = dailyMap.get(t) || { minutes: 0, sessions: 0 };
      dm.sessions += 1;
      dailyMap.set(t, dm);
    }
  }

  const subjects: SubjectWeek[] = [...subj.values()]
    .map((e) => {
      const { days, ...rest } = e;
      void days;
      return rest as SubjectWeek;
    })
    .sort((a, b) => b.minutes - a.minutes || b.sessions - a.sessions);

  // --- weakest units
  const weakestUnits: WeakUnit[] = [...unitAgg.values()]
    .filter((u) => u.total >= 4)
    .map((u) => {
      const accuracy = Math.round((u.score / u.total) * 100);
      return { folderId: u.folderId, unit: u.unit, subject: u.subject, accuracy, sessions: u.sessions, questions: u.total, weak: accuracy < 75 };
    })
    .sort((a, b) => a.accuracy - b.accuracy || b.questions - a.questions)
    .slice(0, 5);

  // --- days
  const daily: ChildWeeklyReport["daily"] = [];
  const today = dayKey();
  for (let i = 0; i < 7; i++) {
    const d = shiftDay(week.from, i);
    const dm = dailyMap.get(d);
    daily.push({ day: d, weekday: arabicDayName(d), minutes: Math.round(dm?.minutes || 0), sessions: dm?.sessions || 0, future: d > today });
  }
  const activeDays = new Set<string>([...dailyMap.keys(), ...attemptDays]).size;

  const t = totalsFor(sessions);
  const p = totalsFor(prevSessions);
  const totalMinutes = Math.round(totalSecs / 60);

  // --- recommended review
  const review: ReviewItem[] = [];
  for (const u of weakestUnits.filter((x) => x.weak).slice(0, 3)) {
    review.push({
      type: "unit",
      folderId: u.folderId,
      text: `مراجعة «${u.unit}»${u.subject ? ` (${u.subject})` : ""}: نتيجتها ${u.accuracy}٪ هذا الأسبوع.`,
    });
  }
  const nowIso = new Date().toISOString();
  const due = db
    .prepare("SELECT COUNT(*) AS n FROM word_progress WHERE child_id = ? AND next_review_at IS NOT NULL AND next_review_at <> '' AND next_review_at <= ?")
    .get(childId, nowIso) as { n: number };
  if (Number(due.n) > 0) {
    review.push({ type: "words", text: `${due.n} كلمة موعد مراجعتها جاء، وتُراجع في صفحة «مراجعة اليوم».` });
  }
  const weakWords = db
    .prepare(
      `SELECT w.word, w.meaning_ar FROM word_progress p JOIN vocab_words w ON w.id = p.word_id
       WHERE p.child_id = ? AND p.wrong_count > p.correct_count AND p.mastery_level < 3
       ORDER BY (p.wrong_count - p.correct_count) DESC LIMIT 5`
    )
    .all(childId) as Array<{ word: string; meaning_ar: string }>;
  if (weakWords.length > 0) {
    review.push({ type: "words", text: `كلمات تحتاج تكرارًا: ${weakWords.map((w) => w.word).join("، ")}.` });
  }
  // subjects studied in the previous two weeks but not this week
  const earlier = sessionsBetween(childId, shiftDay(week.from, -14), prevTo);
  const earlierSubjects = new Map<string, string>();
  for (const s of earlier) {
    const sub = folders.subjectOf(s.folder_id);
    if (sub) earlierSubjects.set(sub.id, sub.name);
  }
  for (const [id, name] of earlierSubjects) {
    if (!subj.has(id)) review.push({ type: "subject", text: `لم يذاكر «${name}» هذا الأسبوع، يُنصح بجلسة قصيرة منها.` });
  }
  const ttDue = db
    .prepare("SELECT COUNT(*) AS n FROM tt_facts WHERE child_id = ? AND next_review_at <> '' AND next_review_at <= ?")
    .get(childId, nowIso) as { n: number };
  if (Number(ttDue.n) > 0) review.push({ type: "times", text: `${ttDue.n} من حقائق جدول الضرب جاء وقت مراجعتها.` });
  const kgStats = getKgWeeklyStats(childId, startIso, endIso);
  const scienceLabStats = getScienceLabWeeklyStats(childId, startIso, endIso);
  if (
    sessions.length === 0 &&
    Number(tt.n) === 0 &&
    attempts.length === 0 &&
    !(kgStats && kgStats.activitiesThisWeek > 0) &&
    !(scienceLabStats && scienceLabStats.labsCompletedThisWeek > 0)
  ) {
    review.push({ type: "general", text: "لا توجد مذاكرة مسجلة هذا الأسبوع. جلسة قصيرة يوميًا تكفي للبدء." });
  }

  const report: ChildWeeklyReport = {
    child: { id: child.id, name: child.name, avatar: child.avatar, gradeLevel: child.grade_level },
    week,
    totals: {
      minutes: totalMinutes,
      sessions: t.sessions + Number(tt.n),
      activeDays,
      accuracy: t.accuracy,
      previousMinutes: p.minutes,
      previousSessions: p.sessions,
      previousAccuracy: p.accuracy,
    },
    daily,
    subjects,
    weakestUnits,
    mastered: {
      words: wordsMastered.size,
      cards: cardRows.length,
      timesTables: masteredTables,
      wordSamples: [...wordsMastered.values()].slice(0, 12),
      bySubject: [...masteredBySubject.values()].sort((a, b) => b.words + b.cards - (a.words + a.cards)),
    },
    recommendedReview: review.slice(0, 8),
    parentQuizzes: getQuizResultsBetween(childId, startIso, endIso),
    studyPlan: getWeeklyPlanStats(childId, week.from, week.to),
    kg: kgStats,
    scienceLab: scienceLabStats,
    digest: "",
  };
  report.digest = buildDigest(report);
  return report;
}

/** A short Arabic text version of the report, ready to paste into a message. */
export function buildDigest(r: ChildWeeklyReport): string {
  const lines: string[] = [];
  lines.push(`${r.child.avatar} ${r.child.name}: ${r.week.label}`);
  const hasKg = Boolean(r.kg && (r.kg.activitiesThisWeek > 0 || r.kg.unitsCompletedTotal > 0));
  const hasLab = Boolean(r.scienceLab && (r.scienceLab.labsCompletedThisWeek > 0 || r.scienceLab.totalLabsCompleted > 0));
  if (r.totals.sessions === 0 && r.totals.minutes === 0 && !hasKg && !hasLab) {
    lines.push("لا توجد مذاكرة مسجلة هذا الأسبوع.");
  } else {
    if (r.totals.sessions > 0 || r.totals.minutes > 0) {
      const acc = r.totals.accuracy === null ? "" : `، ودقة الإجابات ${r.totals.accuracy}٪`;
      lines.push(`ذاكر ${r.totals.minutes} دقيقة في ${r.totals.sessions} جلسة على ${r.totals.activeDays} أيام${acc}.`);
    }
    if (r.subjects.length > 0) {
      lines.push(
        "المواد: " +
          r.subjects
            .map((s) => `${s.name} (${s.minutes} د${s.accuracy === null ? "" : `، ${s.accuracy}٪`})`)
            .join("، ")
      );
    }
    if (r.kg) {
      lines.push(
        `رياض الأطفال (KG): ${r.kg.activitiesThisWeek} نشاط هذا الأسبوع (${r.kg.starsThisWeek} نجمة)، وإجمالي ${r.kg.unitsCompletedTotal} من ${r.kg.totalUnits} وحدة.`
      );
    }
    if (r.scienceLab) {
      lines.push(
        `مختبر العلوم: أنهى ${r.scienceLab.labsCompletedThisWeek} تجربة هذا الأسبوع (إجمالي ${r.scienceLab.totalLabsCompleted} تجربة).`
      );
    }
    if (r.weakestUnits.length > 0) {
      lines.push("أضعف الوحدات: " + r.weakestUnits.slice(0, 3).map((u) => `${u.unit} (${u.accuracy}٪)`).join("، "));
    }
    const mastered: string[] = [];
    if (r.mastered.words) mastered.push(`${r.mastered.words} كلمة`);
    if (r.mastered.cards) mastered.push(`${r.mastered.cards} بطاقة`);
    if (r.mastered.timesTables.length) mastered.push(`جدول ${r.mastered.timesTables.join(" و")}`);
    if (mastered.length) lines.push("أتقن هذا الأسبوع: " + mastered.join("، "));
    if (r.studyPlan && r.studyPlan.planned > 0) {
      const sp = r.studyPlan;
      lines.push(
        `جدول المذاكرة: أنهى ${sp.done} من ${sp.planned} درس (${sp.pct}٪)، وأكمل ${sp.daysCompleted} من ${sp.daysPlanned} أيام` +
          (sp.streak > 0 ? `، سلسلة ${sp.streak} أيام كاملة` : "") +
          (sp.overdueNow > 0 ? `، متأخر ${sp.overdueNow}` : "")
      );
    }
    if (r.parentQuizzes && r.parentQuizzes.length) {
      lines.push(
        "اختبارات ولي الأمر: " +
          r.parentQuizzes.map((q) => `${q.title} (${q.score}/${q.total}، ${q.pct}٪${q.late ? "، متأخر" : ""})`).join("، ")
      );
    }
  }
  for (const item of r.recommendedReview.slice(0, 3)) lines.push("• " + item.text);
  return lines.join("\n");
}

export function getWeeklyReportsForChildren(childIds: string[], week: WeekRange): ChildWeeklyReport[] {
  const out: ChildWeeklyReport[] = [];
  for (const id of childIds) {
    const r = getChildWeeklyReport(id, week);
    if (r) out.push(r);
  }
  return out;
}

export function allChildIds(): string[] {
  return getAllChildren().map((c) => c.id);
}
