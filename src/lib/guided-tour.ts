/**
 * Guided tour («جولة تعريفية»): a short, skippable walkthrough shown
 * once per child on first use, and once more after a big release
 * (bump TOUR_VERSION). This replaces relying on «جديد» badges alone to
 * introduce changes. Seen state is per child + audience in
 * localStorage; skipping counts as seen — it never nags twice.
 */

export const TOUR_VERSION = "2026-12-ui";

export type TourAudience = "kid" | "parent";

export interface TourStep {
  id: string;
  title: string;
  body: string;
  /** Optional «روح لها» destination. */
  href?: string;
  hrefLabel?: string;
}

export const KID_TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    title: "أهلاً بيك في رفيق! 👋",
    body: "أنا رفيق، صاحبك في المذاكرة. خليني أوريك أهم ٤ حاجات في ثواني، وتقدر تتخطى الجولة في أي وقت.",
  },
  {
    id: "start",
    title: "زرار «ابدأ» الكبير",
    body: "في أول شاشة «مذاكرتي» هتلاقي زرار كبير بيقولك تعمل إيه دلوقتي بالظبط. دوسه وابدأ على طول من غير ما تدور.",
    href: "/",
    hrefLabel: "روح لمذاكرتي",
  },
  {
    id: "discover",
    title: "صفحة «اكتشف» 🔍",
    body: "أي ميزة في البرنامج توصلها بالاسم من صفحة «اكتشف» تحت. اكتب «جدول الضرب» أو «قصص» وهتلاقيها فوراً.",
    href: "/discover",
    hrefLabel: "جرّب اكتشف",
  },
  {
    id: "nav",
    title: "٥ أزرار بس تحت",
    body: "التنقل بقى ٥ أزرار ثابتة: مذاكرتي، الواجب، مراجعة اليوم، اكتشف، والمكتبة. وكل حاجة تانية جوه «اكتشف».",
  },
  {
    id: "companion",
    title: "أنا معاك في الركن",
    body: "هتلاقيني صغير في ركن الشاشة بشجعك. دوس عليّا لو عايز تصغرني أو تخفيني أو تلبسني من المتجر. يلا نبدأ! 🎉",
  },
];

export const PARENT_TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    title: "أهلاً بيك في لوحة ولي الأمر",
    body: "رتّبنا اللوحة عشان تجاوبك بسرعة. جولة قصيرة من ٣ خطوات، وتقدر تتخطاها في أي وقت.",
  },
  {
    id: "summary",
    title: "«ملخص اليوم» أول شاشة",
    body: "أول ما تفتح اللوحة هتشوف: ابنك عمل إيه النهارده، ضعيف في إيه، ومحتاج منك إيه — من غير ما تلف في التقارير.",
    href: "/parent",
    hrefLabel: "شوف الملخص",
  },
  {
    id: "sections",
    title: "الأقسام منفصلة وواضحة",
    body: "التقارير في «المتابعة والتقارير»، والواجبات والجدول في قسمهم، والإعدادات والنسخ الاحتياطي في «الإدارة». وبحث «اكتشف» يوصل لأي ميزة بالاسم.",
    href: "/discover",
    hrefLabel: "جرّب اكتشف",
  },
];

export function tourSteps(audience: TourAudience): TourStep[] {
  return audience === "parent" ? PARENT_TOUR_STEPS : KID_TOUR_STEPS;
}

export function tourStorageKey(childId: string | null | undefined, audience: TourAudience): string {
  return `rafeeq-tour:${audience}:${childId || "default"}`;
}

/** Routes where the tour must never interrupt (login, exams, questions). */
export function tourBlockedPath(pathname: string | null | undefined): boolean {
  if (!pathname) return true;
  return /^\/(login|exam|exam-simulator|offline|privacy|terms)(\/|$)/.test(pathname);
}

export function shouldShowTour(opts: {
  audience: TourAudience;
  seenVersion: string | null | undefined;
  pathname: string | null | undefined;
  /** Kid tour only for a signed-in child/parent with an active child. */
  ready: boolean;
}): boolean {
  if (!opts.ready) return false;
  if (opts.seenVersion === TOUR_VERSION) return false;
  if (opts.audience === "kid" && tourBlockedPath(opts.pathname)) return false;
  if (opts.audience === "parent" && !(opts.pathname || "").startsWith("/parent")) return false;
  if (opts.audience === "kid" && (opts.pathname || "").startsWith("/parent")) return false;
  return true;
}
