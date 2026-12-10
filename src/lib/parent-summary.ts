/**
 * «ملخص اليوم» for the parent dashboard (UI review 2026-12-10): the
 * first screen answers three questions — عمل إيه النهارده؟ ضعيف في
 * إيه؟ محتاج مني إيه؟ — built purely from the existing smart-dashboard
 * + parent-insights payloads (no new endpoints, no new data).
 */

export interface SummaryDashboard {
  child: { id: string; name: string; avatar: string; gradeLevel: string };
  activity: {
    sessions: number;
    minutes: number;
    activeDays: number;
    accuracy: number | null;
    xp: number;
    daily: Array<{ day: string; sessions: number; xp: number }>;
  };
  weakSubjects: Array<{ name: string; accuracy: number; questions: number }>;
  weakUnits: Array<{ unit: string; subject: string; accuracy: number }>;
  weakWords: Array<{ word: string; meaning: string; wrong: number }>;
  weakWordsTotal: number;
  dueWords: number;
  reviewOutlook: { dueToday: number; dueTomorrow: number; dueThisWeek: number };
  focus: { total: number };
}

export interface SummaryInsight {
  id: string;
  inactivity: { missedStudyDays: number; alert: boolean; lastActiveDay: string | null };
  rewards: Array<{ id: string; title: string; status: string; pct: number }>;
  mistakesOpen: number;
}

export interface ParentSummaryAction {
  id: string;
  label: string;
  detail: string;
  /** Parent tab to open, or a kid-screen href (focus review). */
  tab?: string;
  href?: string;
  urgent?: boolean;
}

export interface ParentSummary {
  today: { sessions: number; xp: number; active: boolean; headline: string };
  week: { sessions: number; minutes: number; activeDays: number; accuracy: number | null };
  weak: {
    subjects: Array<{ name: string; accuracy: number }>;
    units: Array<{ unit: string; subject: string; accuracy: number }>;
    words: Array<{ word: string; meaning: string; wrong: number }>;
    weakWordsTotal: number;
    dueToday: number;
    mistakesOpen: number;
    headline: string;
  };
  actions: ParentSummaryAction[];
}

export function buildParentSummary(
  dashboard: SummaryDashboard,
  insight: SummaryInsight | null | undefined,
  todayKey: string
): ParentSummary {
  const todayRow = dashboard.activity.daily.find((d) => d.day === todayKey);
  const todaySessions = todayRow?.sessions ?? 0;
  const todayXp = todayRow?.xp ?? 0;
  const active = todaySessions > 0 || todayXp > 0;
  const name = dashboard.child.name;

  const subjects = dashboard.weakSubjects.slice(0, 3).map((s) => ({ name: s.name, accuracy: s.accuracy }));
  const units = dashboard.weakUnits.slice(0, 3);
  const words = dashboard.weakWords.slice(0, 5);
  const mistakesOpen = insight?.mistakesOpen ?? 0;
  const dueToday = dashboard.reviewOutlook?.dueToday ?? dashboard.dueWords ?? 0;

  const weakHeadline = subjects.length
    ? `أضعف مادة: ${subjects[0].name} (دقة ${subjects[0].accuracy}٪)`
    : dashboard.weakWordsTotal > 0
      ? `${dashboard.weakWordsTotal} كلمة لسه صعبة عليه`
      : mistakesOpen > 0
        ? `${mistakesOpen} خطأ مفتوح في دفتر الأخطاء`
        : "مفيش نقاط ضعف واضحة دلوقتي — برافو عليه! 🎉";

  const actions: ParentSummaryAction[] = [];
  if (insight?.inactivity.alert) {
    actions.push({
      id: "inactivity",
      label: `${name} غايب عن المذاكرة`,
      detail: `فاته ${insight.inactivity.missedStudyDays} يوم مذاكرة${insight.inactivity.lastActiveDay ? ` — آخر نشاط ${insight.inactivity.lastActiveDay}` : ""}. شجّعه يبدأ بمراجعة قصيرة النهارده.`,
      tab: "weekly",
      urgent: true,
    });
  }
  for (const r of insight?.rewards ?? []) {
    if (r.status === "achieved") {
      actions.push({
        id: `reward-${r.id}`,
        label: `مكافأة مستحقة: ${r.title}`,
        detail: `${name} حقق الهدف — سلّم المكافأة وعلّمها كمُسلّمة من تقرير الأسبوع.`,
        tab: "weekly",
        urgent: true,
      });
    }
  }
  if (dashboard.focus.total > 0) {
    actions.push({
      id: "focus-review",
      label: "ابدأ مراجعة على نقاط الضعف",
      detail: `${dashboard.focus.total} سؤال/كلمة متجهزين من أضعف نقاطه بالظبط.`,
      href: "/focus-review",
    });
  }
  if (mistakesOpen >= 5) {
    actions.push({
      id: "mistakes",
      label: "راجع دفتر الأخطاء معاه",
      detail: `${mistakesOpen} خطأ لسه مفتوح — اختبار السبت بيتبني منهم.`,
      tab: "weekly",
    });
  }
  if (!active && !insight?.inactivity.alert) {
    actions.push({
      id: "start-today",
      label: "لسه مبدأش النهارده",
      detail: dueToday > 0 ? `عنده ${dueToday} مراجعة مستحقة النهارده.` : "شجّعه يفتح «مراجعة اليوم» ويبدأ.",
      href: "/daily-review",
    });
  }
  if (actions.length === 0) {
    actions.push({
      id: "all-good",
      label: "مفيش حاجة مستنياك 👌",
      detail: `${name} ماشي كويس. بص على تقرير الأسبوع لو عايز تفاصيل أكتر.`,
      tab: "weekly",
    });
  }

  return {
    today: {
      sessions: todaySessions,
      xp: todayXp,
      active,
      headline: active
        ? `ذاكر النهارده: ${todaySessions} جلسة وكسب ${todayXp} XP`
        : "لسه مفيش مذاكرة النهارده",
    },
    week: {
      sessions: dashboard.activity.sessions,
      minutes: dashboard.activity.minutes,
      activeDays: dashboard.activity.activeDays,
      accuracy: dashboard.activity.accuracy,
    },
    weak: {
      subjects,
      units,
      words,
      weakWordsTotal: dashboard.weakWordsTotal,
      dueToday,
      mistakesOpen,
      headline: weakHeadline,
    },
    actions,
  };
}
