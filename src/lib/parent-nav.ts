/**
 * Parent dashboard navigation model.
 *
 * Single source of truth for which sections exist, their order, and how
 * they are grouped in the sidebar (desktop) / chip grid (mobile).
 * Conditional sections (study plan, parent quizzes, owner-only tools)
 * are filtered out here so the page never renders a dead entry, and
 * every visible section stays reachable in one click — no horizontal
 * scrolling tab strip.
 */

export type ParentTab =
  | "summary"
  | "folders"
  | "ai"
  | "report"
  | "weekly"
  | "homework"
  | "children"
  | "settings"
  | "admin"
  | "reports"
  | "quizzes"
  | "plan";

export interface ParentNavItem {
  key: ParentTab;
  label: string;
}

export interface ParentNavGroup {
  title: string;
  items: ParentNavItem[];
}

export interface ParentNavFlags {
  studyPlanEnabled: boolean;
  parentQuizzesEnabled: boolean;
  isOwner: boolean;
}

export const PARENT_TAB_KEYS: ParentTab[] = [
  "summary",
  "folders",
  "ai",
  "report",
  "weekly",
  "homework",
  "children",
  "settings",
  "admin",
  "reports",
  "quizzes",
  "plan",
];

export function isParentTab(value: string | null | undefined): value is ParentTab {
  return !!value && (PARENT_TAB_KEYS as string[]).includes(value);
}

export function parentNavGroups(flags: ParentNavFlags): ParentNavGroup[] {
  const groups: ParentNavGroup[] = [
    {
      // Summary first: عمل إيه النهارده / ضعيف في إيه / محتاج مني إيه.
      title: "الملخص",
      items: [{ key: "summary", label: "ملخص اليوم" }],
    },
    {
      title: "المحتوى",
      items: [
        { key: "folders", label: "المجلدات والمحتوى" },
        { key: "ai", label: "استيراد ذكي (PDF / صور)" },
      ],
    },
    {
      title: "المتابعة والتقارير",
      items: [
        { key: "report", label: "تقرير تقدم الطفل" },
        { key: "weekly", label: "تقرير الأسبوع" },
      ],
    },
    {
      title: "الواجبات والجدول",
      items: [
        { key: "homework", label: "الواجبات" },
        ...(flags.studyPlanEnabled
          ? [{ key: "plan" as ParentTab, label: "جدول المذاكرة" }]
          : []),
        ...(flags.parentQuizzesEnabled
          ? [{ key: "quizzes" as ParentTab, label: "اختبارات الأولاد" }]
          : []),
      ],
    },
    {
      title: "الإدارة",
      items: [
        { key: "children", label: "إدارة الأطفال" },
        { key: "settings", label: "الإعدادات والنسخ" },
        ...(flags.isOwner
          ? [{ key: "reports" as ParentTab, label: "بلاغات الأخطاء" }]
          : []),
        ...(flags.isOwner
          ? [{ key: "admin" as ParentTab, label: "إدارة المستخدمين" }]
          : []),
      ],
    },
  ];
  return groups.filter((g) => g.items.length > 0);
}
