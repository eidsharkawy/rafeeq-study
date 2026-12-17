import { getChildById, getDb } from "./db";
import { dayKey } from "./dates";

/**
 * سجل الطالب: قراءة فقط من النتائج المسجلة فعلياً.
 * لا ننشئ جداول ولا نغيّر أي نتيجة؛ الجداول الاختيارية غير الموجودة تُتخطى.
 */
export type StudentHistoryCategory = "exam" | "challenge" | "training";

export interface StudentHistoryEntry {
  id: string;
  category: StudentHistoryCategory;
  title: string;
  subject: string;
  detail: string;
  occurredAt: string;
  score: number | null;
  total: number | null;
  points: number | null;
  xp: number | null;
  stars: number | null;
}

export interface StudentHistory {
  child: { id: string; name: string; avatar: string; gradeLevel: string } | null;
  summary: {
    totalXp: number;
    todayActivities: number;
    todayXp: number;
    weekActivities: number;
    weekXp: number;
    recoveredPoints: number;
    pendingRecoveryPoints: number;
  };
  entries: StudentHistoryEntry[];
}

const SUBJECT_LABELS: Record<string, string> = {
  english: "اللغة الإنجليزية",
  arabic: "اللغة العربية",
  science: "العلوم",
  social: "الدراسات الاجتماعية",
  math: "الرياضيات",
  religion: "التربية الدينية",
  other: "مادة دراسية",
};

const MODE_LABELS: Record<string, string> = {
  practice: "تدريب",
  "daily-review": "مراجعة اليوم",
  "focus-review": "مراجعة مركزة",
  "subject-quiz": "اختبار المادة",
  "concept-cards": "بطاقات المفاهيم",
  flashcards: "بطاقات النطق",
  "vocab-mcq": "اختيار من متعدد",
  "listen-pick": "اسمع واختار",
  "match-pairs": "لعبة التوصيل",
  "memory-flip": "لعبة الذاكرة",
  "word-catch": "صياد الكلمات",
  "sentence-hero": "سباق البطل",
  "spell-builder": "رتّب الحروف",
  dictation: "الإملاء",
  "dictation-ar": "إملاء عربي",
  pronounce: "انطق الكلمة",
  pronunciation: "تدريب النطق",
};

const XP_LABELS: Record<string, { title: string; category: StudentHistoryCategory; subject: string }> = {
  word: { title: "تدريب كلمات", category: "training", subject: "الكلمات" },
  battle: { title: "مطاردة مشرط الشرير", category: "challenge", subject: "أسئلة وتدريب" },
  challenge_win: { title: "الفوز بتحدي الإخوات", category: "challenge", subject: "تحديات العيلة" },
  duel: { title: "مبارزة الإخوات", category: "challenge", subject: "تحديات" },
  "family-live": { title: "تحدي العيلة المباشر", category: "challenge", subject: "تحديات العيلة" },
  "challenge-plus": { title: "تحدي إضافي", category: "challenge", subject: "أسئلة" },
  focus: { title: "جلسة تركيز", category: "training", subject: "مذاكرة" },
  "summary-audio": { title: "سماع ملخص الدرس الصوتي 🎧", category: "training", subject: "سماع الدرس" },
  bedtime: { title: "مراجعة قبل النوم", category: "training", subject: "مراجعة" },
  "bedtime-flashcards": { title: "بطاقات قبل النوم", category: "training", subject: "مراجعة" },
  "daily-math": { title: "مسألة رياضيات اليوم", category: "training", subject: "الرياضيات" },
  "arabic-reading": { title: "القراءة بالعربية", category: "training", subject: "اللغة العربية" },
  "math-steps": { title: "خطوات حل الرياضيات", category: "training", subject: "الرياضيات" },
  adventure: { title: "مغامرة الأسئلة", category: "challenge", subject: "مغامرات" },
  "smart-bank": { title: "بنك الأسئلة الذكي", category: "training", subject: "مراجعة" },
  "treasure-map": { title: "خريطة الكنز", category: "challenge", subject: "مغامرات" },
  "virtual-lab": { title: "المختبر الافتراضي", category: "training", subject: "العلوم" },
  science_lab: { title: "المختبر العلمي", category: "training", subject: "العلوم" },
  "story-library": { title: "أسئلة مكتبة القصص", category: "training", subject: "قصص" },
  "word-story": { title: "قصة كلمة صعبة", category: "training", subject: "الكلمات" },
  "bedtime-story": { title: "قصة قبل النوم", category: "training", subject: "قصص" },
  "plan-day": { title: "إكمال خطة مذاكرة اليوم", category: "training", subject: "خطة المذاكرة" },
};

const REPRESENTED_XP_KINDS = new Set([
  "session",
  "exam",
  "challenge",
  "parent-quiz",
  "parent-quiz-retake",
  "saturday-test",
  "word-sprint",
  "kg_activity",
  "kg_unit",
]);

function n(value: unknown): number {
  const x = Number(value || 0);
  return Number.isFinite(x) ? x : 0;
}

function parseObject(raw: unknown): Record<string, unknown> {
  try {
    const v = JSON.parse(String(raw || "{}"));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function parseArray(raw: unknown): unknown[] {
  try {
    const v = JSON.parse(String(raw || "[]"));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** Saturday-start school week in Riyadh; Friday belongs to the week just finished. */
export function studentHistoryWeekStart(now = new Date()): string {
  const today = dayKey(now);
  const dow = new Date(`${today}T12:00:00+03:00`).getUTCDay(); // 0 Sun … 5 Fri, 6 Sat
  const back = (dow + 1) % 7;
  return dayKey(new Date(`${today}T12:00:00+03:00`).getTime() - back * 86_400_000);
}

export function getStudentHistory(childId: string, now = new Date()): StudentHistory {
  const db = getDb();
  const childRow = getChildById(childId);
  const child = childRow
    ? {
        id: childRow.id,
        name: childRow.name,
        avatar: childRow.avatar || "🦁",
        gradeLevel: childRow.grade_level || "",
      }
    : null;

  const tableExists = (name: string) =>
    Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
  const all = <T>(sql: string, ...args: unknown[]): T[] =>
    db.prepare(sql).all(...(args as never[])) as unknown as T[];

  // XP lookup by the exact activity reference where the app recorded one.
  const xpByKindRef = new Map<string, number>();
  const xpRows = tableExists("xp_events")
    ? all<{ id: number; kind: string; xp: number; ref: string; day: string; created_at: string }>(
        "SELECT id, kind, xp, ref, day, created_at FROM xp_events WHERE child_id = ? ORDER BY created_at DESC LIMIT 5000",
        childId
      )
    : [];
  for (const row of xpRows) {
    const key = `${row.kind}\u0000${row.ref || ""}`;
    xpByKindRef.set(key, (xpByKindRef.get(key) || 0) + n(row.xp));
  }
  const xpFor = (kind: string, ref: string) => xpByKindRef.get(`${kind}\u0000${ref}`) ?? null;

  // Folder ancestors give the real subject for a lesson/unit result.
  const folders = tableExists("folders")
    ? all<{ id: string; parent_id: string | null; name: string; kind: string; subject_type: string }>(
        "SELECT id, parent_id, name, kind, subject_type FROM folders"
      )
    : [];
  const folderById = new Map(folders.map((f) => [f.id, f]));
  const subjectForFolder = (folderId: string | null | undefined) => {
    let cur = folderId ? folderById.get(folderId) : undefined;
    let subjectName = "";
    let guard = 0;
    while (cur && guard++ < 12) {
      if (cur.kind === "subject") subjectName = cur.name;
      if (!subjectName && cur.subject_type) subjectName = SUBJECT_LABELS[cur.subject_type] || "";
      cur = cur.parent_id ? folderById.get(cur.parent_id) : undefined;
    }
    return subjectName || "مادة دراسية";
  };
  const folderName = (folderId: string | null | undefined) =>
    (folderId && folderById.get(folderId)?.name) || "";

  const entries: StudentHistoryEntry[] = [];
  const push = (entry: StudentHistoryEntry) => {
    if (entry.occurredAt) entries.push(entry);
  };

  // Mock exams / full exam simulator results.
  if (tableExists("mock_exams")) {
    const rows = all<{
      id: string; subject_folder_id: string; title: string; score: number; total: number;
      report_json: string; finished_at: string | null; started_at: string;
    }>(
      `SELECT id, subject_folder_id, title, score, total, report_json, finished_at, started_at
       FROM mock_exams WHERE child_id = ? AND status = 'done'
       ORDER BY COALESCE(finished_at, started_at) DESC LIMIT 500`,
      childId
    );
    for (const r of rows) {
      const report = parseObject(r.report_json);
      const reportXp = report.xp === undefined ? null : n(report.xp);
      push({
        id: `exam:${r.id}`,
        category: "exam",
        title: r.title || "امتحان تجريبي",
        subject: subjectForFolder(r.subject_folder_id),
        detail: folderName(r.subject_folder_id),
        occurredAt: r.finished_at || r.started_at,
        score: n(r.score),
        total: n(r.total),
        points: null,
        xp: reportXp ?? xpFor("exam", r.id),
        stars: null,
      });
    }
  }

  // Every attempt at a parent/teacher quiz, including retakes.
  if (tableExists("parent_quiz_attempts") && tableExists("parent_quiz_assignments") && tableExists("parent_quizzes")) {
    const rows = all<{
      id: string; assignment_id: string; attempt_no: number; score: number; total: number;
      xp: number; finished_at: string; title: string; subject_name: string; subject_type: string;
    }>(
      `SELECT a.id, a.assignment_id, a.attempt_no, a.score, a.total, a.xp, a.finished_at,
              q.title, q.subject_name, q.subject_type
       FROM parent_quiz_attempts a
       JOIN parent_quiz_assignments asn ON asn.id = a.assignment_id
       JOIN parent_quizzes q ON q.id = asn.quiz_id
       WHERE asn.child_id = ? ORDER BY a.finished_at DESC LIMIT 500`,
      childId
    );
    for (const r of rows) {
      push({
        id: `parent-quiz:${r.id}`,
        category: "exam",
        title: r.title || "اختبار",
        subject: r.subject_name || SUBJECT_LABELS[r.subject_type] || "مادة دراسية",
        detail: n(r.attempt_no) > 1 ? `المحاولة ${n(r.attempt_no)}` : "اختبار من ولي الأمر",
        occurredAt: r.finished_at,
        score: n(r.score),
        total: n(r.total),
        points: null,
        xp: n(r.xp),
        stars: null,
      });
    }
  }

  // Sibling challenges, including the times-tables challenge.
  if (tableExists("challenge_entries") && tableExists("family_challenges")) {
    const rows = all<{
      challenge_id: string; kind: string; title: string; score: number; total: number;
      points: number; completed_at: string;
    }>(
      `SELECT e.challenge_id, c.kind, c.title, e.score, e.total, e.points, e.completed_at
       FROM challenge_entries e JOIN family_challenges c ON c.id = e.challenge_id
       WHERE e.child_id = ? AND e.completed_at IS NOT NULL
       ORDER BY e.completed_at DESC LIMIT 500`,
      childId
    );
    for (const r of rows) {
      push({
        id: `challenge:${r.challenge_id}`,
        category: "challenge",
        title: r.title || "تحدي الإخوات",
        subject: r.kind === "times" ? "الرياضيات · جدول الضرب" : "أسئلة الصف",
        detail: "",
        occurredAt: r.completed_at,
        score: n(r.score),
        total: n(r.total),
        points: n(r.points),
        xp: xpFor("challenge", r.challenge_id),
        stars: null,
      });
    }
  }

  // Finished practice/game sessions. Mock-exam and parent-quiz sessions are
  // already shown from their own result tables, so exclude those duplicates.
  if (tableExists("practice_sessions")) {
    const rows = all<{
      id: string; folder_id: string | null; mode: string; score: number; total: number;
      stars_earned: number; created_at: string;
    }>(
      `SELECT id, folder_id, mode, score, total, stars_earned, created_at
       FROM practice_sessions
       WHERE child_id = ? AND mode NOT IN ('mock-exam', 'parent-quiz')
       ORDER BY created_at DESC LIMIT 800`,
      childId
    );
    for (const r of rows) {
      const isQuiz = r.mode === "subject-quiz";
      push({
        id: `practice:${r.id}`,
        category: isQuiz ? "exam" : "training",
        title: MODE_LABELS[r.mode] || "تدريب",
        subject: r.folder_id ? subjectForFolder(r.folder_id) : "مراجعة عامة",
        detail: folderName(r.folder_id),
        occurredAt: r.created_at,
        score: n(r.score),
        total: n(r.total),
        points: null,
        xp: xpFor("session", String(r.id)),
        stars: n(r.stars_earned),
      });
    }
  }

  // Times-tables tests and speed runs.
  if (tableExists("tt_tests")) {
    const rows = all<{ id: number; kind: string; table_n: number; total: number; correct: number; passed: number; created_at: string }>(
      "SELECT id, kind, table_n, total, correct, passed, created_at FROM tt_tests WHERE child_id = ? ORDER BY created_at DESC LIMIT 300",
      childId
    );
    for (const r of rows) {
      push({
        id: `tt-test:${r.id}`,
        category: "training",
        title: r.table_n > 0 ? `اختبار جدول ${n(r.table_n)}` : "اختبار جدول الضرب",
        subject: "الرياضيات",
        detail: r.passed ? "ناجح ✅" : "محاولة تدريب",
        occurredAt: r.created_at,
        score: n(r.correct),
        total: n(r.total),
        points: null,
        xp: null,
        stars: null,
      });
    }
  }
  if (tableExists("tt_speed")) {
    const rows = all<{ id: number; score: number; attempted: number; created_at: string }>(
      "SELECT id, score, attempted, created_at FROM tt_speed WHERE child_id = ? ORDER BY created_at DESC LIMIT 300",
      childId
    );
    for (const r of rows) {
      push({
        id: `tt-speed:${r.id}`,
        category: "challenge",
        title: "تحدي سرعة جدول الضرب",
        subject: "الرياضيات",
        detail: "",
        occurredAt: r.created_at,
        score: n(r.score),
        total: n(r.attempted),
        points: null,
        xp: null,
        stars: null,
      });
    }
  }

  // Saturday mistake-notebook test.
  if (tableExists("saturday_tests")) {
    const rows = all<{ week_key: string; items_json: string; answers_json: string; completed_at: string | null }>(
      "SELECT week_key, items_json, answers_json, completed_at FROM saturday_tests WHERE child_id = ? AND completed_at IS NOT NULL ORDER BY completed_at DESC LIMIT 100",
      childId
    );
    for (const r of rows) {
      const items = parseArray(r.items_json) as Array<Record<string, unknown>>;
      const answers = parseObject(r.answers_json);
      const score = items.filter((item) => {
        const id = String(item.id || item.question_id || "");
        return id && String(answers[id] ?? "") === String(item.correct_answer ?? item.answer ?? "");
      }).length;
      push({
        id: `saturday:${r.week_key}`,
        category: "exam",
        title: "اختبار أخطاء السبت",
        subject: "دفتر الأخطاء",
        detail: "",
        occurredAt: r.completed_at || "",
        score,
        total: items.length,
        points: null,
        xp: xpFor("saturday-test", r.week_key),
        stars: null,
      });
    }
  }

  // Word sprint.
  if (tableExists("word_sprint_sessions")) {
    const rows = all<{ id: string; finished_at: string | null; score: number | null; answered: number | null }>(
      "SELECT id, finished_at, score, answered FROM word_sprint_sessions WHERE child_id = ? AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 300",
      childId
    );
    for (const r of rows) {
      push({
        id: `word-sprint:${r.id}`,
        category: "challenge",
        title: "تحدي الكلمات في دقيقة",
        subject: "الكلمات",
        detail: "",
        occurredAt: r.finished_at || "",
        score: n(r.score),
        total: n(r.answered),
        points: null,
        xp: xpFor("word-sprint", dayKey(new Date(r.finished_at || now))),
        stars: null,
      });
    }
  }

  // Finished homework.
  if (tableExists("homework_sessions")) {
    const rows = all<{ id: string; title: string; subject: string; score: number | null; total: number | null; updated_at: string }>(
      "SELECT id, title, subject, score, total, updated_at FROM homework_sessions WHERE child_id = ? AND status = 'done' ORDER BY updated_at DESC LIMIT 300",
      childId
    );
    for (const r of rows) {
      push({
        id: `homework:${r.id}`,
        category: "training",
        title: r.title || "حل الواجب",
        subject: SUBJECT_LABELS[r.subject] || "واجب",
        detail: "",
        occurredAt: r.updated_at,
        score: r.score === null ? null : n(r.score),
        total: r.total === null ? null : n(r.total),
        points: null,
        xp: null,
        stars: null,
      });
    }
  }

  // KG completed activities (the table keeps the latest/best result per activity).
  if (tableExists("kg_progress") && tableExists("kg_units")) {
    const rows = all<{
      unit_id: string; activity: string; stars: number; plays: number; xp: number;
      completed_at: string | null; updated_at: string; title: string; track: string;
    }>(
      `SELECT p.unit_id, p.activity, p.stars, p.plays, p.xp, p.completed_at, p.updated_at, u.title, u.track
       FROM kg_progress p JOIN kg_units u ON u.id = p.unit_id
       WHERE p.child_id = ? AND p.activity != '__unit__' AND p.completed_at IS NOT NULL
       ORDER BY p.updated_at DESC LIMIT 500`,
      childId
    );
    for (const r of rows) {
      push({
        id: `kg:${r.unit_id}:${r.activity}`,
        category: "training",
        title: r.title || "نشاط رياض الأطفال",
        subject: r.track === "math" ? "الرياضيات" : r.track === "arabic" ? "اللغة العربية" : r.track === "english" ? "اللغة الإنجليزية" : "رياض الأطفال",
        detail: n(r.plays) > 1 ? `لعبها ${n(r.plays)} مرات` : "",
        occurredAt: r.updated_at || r.completed_at || "",
        score: null,
        total: null,
        points: null,
        xp: n(r.xp),
        stars: n(r.stars),
      });
    }
  }

  // Recovery points, grouped by day so a big settlement stays readable.
  const recoveryByDay = new Map<string, { xp: number; count: number; at: string }>();
  for (const row of xpRows) {
    if (row.kind !== "recovery" && row.kind !== "recovery-mastery") continue;
    const cur = recoveryByDay.get(row.day) || { xp: 0, count: 0, at: row.created_at };
    cur.xp += n(row.xp);
    cur.count += 1;
    if (row.created_at > cur.at) cur.at = row.created_at;
    recoveryByDay.set(row.day, cur);
  }
  for (const [day, r] of recoveryByDay) {
    push({
      id: `recovery:${day}`,
      category: "training",
      title: "استرجاع نقاط دفتر الأخطاء ⭐",
      subject: "دفتر الأخطاء",
      detail: r.count > 1 ? `رجعت نقاط ${r.count} سؤال` : "رجعت نقاط سؤال",
      occurredAt: r.at,
      score: null,
      total: null,
      points: r.xp,
      xp: r.xp,
      stars: null,
    });
  }

  // XP-only activities not represented by a result table above, grouped by
  // day/kind so word-by-word XP does not flood the child's history.
  const xpOnly = new Map<string, { kind: string; day: string; xp: number; count: number; at: string }>();
  for (const row of xpRows) {
    if (REPRESENTED_XP_KINDS.has(row.kind) || row.kind === "recovery" || row.kind === "recovery-mastery") continue;
    const key = `${row.day}\u0000${row.kind}`;
    const cur = xpOnly.get(key) || { kind: row.kind, day: row.day, xp: 0, count: 0, at: row.created_at };
    cur.xp += n(row.xp);
    cur.count += 1;
    if (row.created_at > cur.at) cur.at = row.created_at;
    xpOnly.set(key, cur);
  }
  for (const r of xpOnly.values()) {
    const meta = XP_LABELS[r.kind] || { title: "نشاط مذاكرة", category: "training" as const, subject: "مذاكرة" };
    push({
      id: `xp:${r.day}:${r.kind}`,
      category: meta.category,
      title: meta.title,
      subject: meta.subject,
      detail: r.count > 1 ? `${r.count} مرات في اليوم` : "",
      occurredAt: r.at,
      score: null,
      total: null,
      points: null,
      xp: r.xp,
      stars: null,
    });
  }

  entries.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

  const today = dayKey(now);
  const weekStart = studentHistoryWeekStart(now);
  const entryDay = (e: StudentHistoryEntry) => dayKey(new Date(e.occurredAt));
  const totalXp = xpRows.reduce((sum, r) => sum + n(r.xp), 0);
  const todayXp = xpRows.filter((r) => r.day === today).reduce((sum, r) => sum + n(r.xp), 0);
  const weekXp = xpRows.filter((r) => r.day >= weekStart && r.day <= today).reduce((sum, r) => sum + n(r.xp), 0);
  const recoveredPoints = [...recoveryByDay.values()].reduce((sum, r) => sum + r.xp, 0);
  let pendingRecoveryPoints = 0;
  if (tableExists("mistake_points")) {
    const row = db
      .prepare("SELECT COALESCE(SUM(pending), 0) AS n FROM mistake_points WHERE child_id = ?")
      .get(childId) as { n: number } | undefined;
    pendingRecoveryPoints = n(row?.n);
  }

  return {
    child,
    summary: {
      totalXp,
      todayActivities: entries.filter((e) => entryDay(e) === today).length,
      todayXp,
      weekActivities: entries.filter((e) => entryDay(e) >= weekStart && entryDay(e) <= today).length,
      weekXp,
      recoveredPoints,
      pendingRecoveryPoints,
    },
    entries: entries.slice(0, 300),
  };
}
