/**
 * Printable achievement certificates (stage 7) — pure core, no DB.
 *
 * Eligibility rules (from real recorded progress only, see certificates.ts):
 * - Unit: a `unit` folder the child can see, with at least UNIT_MIN_ITEMS
 *   learnable items (vocab words + study cards, unit + descendants) and at
 *   least UNIT_MASTERY_RATIO of them mastered. "Mastered" is the app's own
 *   definition everywhere (folder stats, badges): mastery_level >= 3.
 * - Times table: tt_progress.mastered = 1 for that table (the table test
 *   already enforces accuracy + speed in times-content).
 * - Times final: an existing tt_certificates row (final test passed).
 * - Badge: an existing child_rewards badge row (times_master is folded into
 *   the times-final certificate when that row exists, never duplicated).
 */

export const MASTERY_LEVEL = 3;
export const UNIT_MIN_ITEMS = 5;
export const UNIT_MASTERY_RATIO = 0.8;

export type CertificateKind = "unit" | "times_table" | "times_final" | "badge";

export interface CertificateAchievement {
  /** Stable per child: unit:<folderId> | times-table:<n> | times-final | badge:<code> */
  key: string;
  kind: CertificateKind;
  title: string;
  detail: string;
  emoji: string;
  /** ISO timestamp the achievement was actually earned (recorded progress). */
  earnedAt: string;
}

export interface IssuedCertificate extends CertificateAchievement {
  /** Unguessable id (random UUID) — never sequential, never derived from child. */
  id: string;
  childId: string;
  childName: string;
  gradeLevel: string;
  issuedAt: string;
}

export function isUnitEligible(totalItems: number, masteredItems: number): boolean {
  const total = Math.floor(Number(totalItems) || 0);
  const mastered = Math.floor(Number(masteredItems) || 0);
  if (total < UNIT_MIN_ITEMS || mastered < 0 || mastered > total) return false;
  return mastered / total >= UNIT_MASTERY_RATIO;
}

export function unitAchievement(input: {
  folderId: string;
  unitName: string;
  subjectName?: string;
  totalItems: number;
  masteredItems: number;
  earnedAt: string;
}): CertificateAchievement {
  const subject = (input.subjectName || "").trim();
  return {
    key: `unit:${input.folderId}`,
    kind: "unit",
    title: `إتمام وحدة «${input.unitName.trim()}»`,
    detail:
      `أتقن ${input.masteredItems} من ${input.totalItems} عنصرًا` +
      (subject ? ` في ${subject}` : "") +
      ` بمستوى إتقان ${MASTERY_LEVEL} أو أكثر.`,
    emoji: "🎓",
    earnedAt: input.earnedAt,
  };
}

export function timesTableAchievement(tableN: number, earnedAt: string): CertificateAchievement {
  return {
    key: `times-table:${tableN}`,
    kind: "times_table",
    title: `إتقان جدول ضرب ${tableN}`,
    detail: `أتقن جدول ضرب ${tableN} بدقة وسرعة ونجح في اختبار الجدول.`,
    emoji: "✖️",
    earnedAt,
  };
}

export function timesFinalAchievement(earnedAt: string): CertificateAchievement {
  return {
    key: "times-final",
    kind: "times_final",
    title: "حافظ جدول الضرب",
    detail: "أتقن جداول الضرب من ٢ إلى ١٢ بدقة وسرعة، ونجح في الاختبار الشامل.",
    emoji: "🏅",
    earnedAt,
  };
}

export function badgeAchievement(input: {
  code: string;
  title: string;
  desc: string;
  emoji: string;
  earnedAt: string;
}): CertificateAchievement {
  return {
    key: `badge:${input.code}`,
    kind: "badge",
    title: input.title,
    detail: input.desc,
    emoji: input.emoji || "🏆",
    earnedAt: input.earnedAt,
  };
}

/** Arabic long date in Riyadh time, e.g. «٨ ديسمبر ٢٠٢٦». Empty on bad input. */
export function formatCertificateDate(iso: string): string {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "";
  return new Intl.DateTimeFormat("ar-EG", {
    dateStyle: "long",
    timeZone: "Asia/Riyadh",
  }).format(new Date(t));
}

/** The exact lines printed on the certificate sheet (content model). */
export function certificateLines(cert: IssuedCertificate): {
  brand: string;
  heading: string;
  intro: string;
  childName: string;
  gradeLevel: string;
  title: string;
  detail: string;
  dateLabel: string;
  signatureLabel: string;
} {
  return {
    brand: "رفيق المذاكرة",
    heading: "شهادة تقدير",
    intro: "تشهد «رفيق المذاكرة» بأن البطل/البطلة",
    childName: cert.childName,
    gradeLevel: cert.gradeLevel,
    title: cert.title,
    detail: cert.detail,
    dateLabel: formatCertificateDate(cert.earnedAt),
    signatureLabel: "توقيع ولي الأمر",
  };
}
