/**
 * Foundation subjects ("تأسيس اللغة الإنجليزية" + "تأسيس الرياضيات"):
 * one shared library (`lib:foundation`, see grades.ts) that every child can
 * open regardless of grade. Stable folder ids so the seed, the folder page
 * (times-tables entry point) and tests all agree without a schema change.
 */

export const FOUNDATION_ROOT_ID = "foundation-root";
export const FOUNDATION_ENGLISH_SUBJECT_ID = "foundation-english";
export const FOUNDATION_MATH_SUBJECT_ID = "foundation-math";

export function isFoundationMathSubjectId(folderId: string | null | undefined): boolean {
  return folderId === FOUNDATION_MATH_SUBJECT_ID;
}

/**
 * Fun unit artwork (hand-drawn unified SVG set in public/foundation/,
 * same warm palette as the app, no written words inside the pictures).
 * Keyed by the stable foundation unit folder ids; the times-tables hub
 * has its own picture. Every picture carries an Arabic alt text.
 */
export interface FoundationArt {
  src: string;
  altAr: string;
}

export const FOUNDATION_UNIT_ART: Record<string, FoundationArt> = {
  "foundation-english-prepositions": {
    src: "/foundation/english-prepositions.svg",
    altAr: "رسمة قطة قاعدة داخل صندوق وكورة جنب الصندوق",
  },
  "foundation-english-question-words": {
    src: "/foundation/english-question-words.svg",
    altAr: "رسمة فقاعة كلام فيها علامات استفهام وعدسة مكبرة",
  },
  "foundation-english-pronouns": {
    src: "/foundation/english-pronouns.svg",
    altAr: "رسمة ثلاثة أطفال أصحاب واقفين جنب بعض",
  },
  "foundation-english-verb-to-be": {
    src: "/foundation/english-verb-to-be.svg",
    altAr: "رسمة ثلاث نحلات فرحانة بتطير فوق الورد",
  },
  "foundation-english-a-an-the": {
    src: "/foundation/english-a-an-the.svg",
    altAr: "رسمة تفاحة وشمسية وشمس وكل واحدة عليها بطاقة تعريف",
  },
  "foundation-english-plurals": {
    src: "/foundation/english-plurals.svg",
    altAr: "رسمة تفاحة واحدة بتتحول لتفاحات كتير ملونة",
  },
  "foundation-english-paragraph-writing": {
    src: "/foundation/english-paragraph-writing.svg",
    altAr: "رسمة ورقة برجراف وقلم رصاص ونجوم",
  },
  "foundation-english-present-simple": {
    src: "/foundation/english-present-simple.svg",
    altAr: "رسمة شمس فرحانة وساعة بتدل على الروتين اليومي",
  },
  "foundation-math-addition_subtraction": {
    src: "/foundation/math-addition-subtraction.svg",
    altAr: "رسمة تفاح بيتجمع في سلة مع علامتي الجمع والطرح",
  },
  "foundation-math-place_value": {
    src: "/foundation/math-place-value.svg",
    altAr: "رسمة بيت القيمة المكانية فيه أعمدة عشرات ومكعبات آحاد",
  },
  "foundation-math-fractions": {
    src: "/foundation/math-fractions.svg",
    altAr: "رسمة بيتزا متقسمة أرباع ملونة ودائرة متقسمة نصفين",
  },
  "foundation-math-shapes_measurement": {
    src: "/foundation/math-shapes-measurement.svg",
    altAr: "رسمة مثلث ومربع ودائرة فرحانة ومسطرة للقياس",
  },
  "foundation-math-multiplication_division_concept": {
    src: "/foundation/math-multiplication-division.svg",
    altAr: "رسمة مجموعات نجوم مرتبة وبسكويت بيتقسم على أطباق",
  },
  "foundation-math-patterns_ordering": {
    src: "/foundation/math-patterns-ordering.svg",
    altAr: "رسمة خرز ملون بنمط متكرر وأعمدة بتكبر بالترتيب",
  },
};

export const TIMES_TABLES_ART: FoundationArt = {
  src: "/foundation/times-tables.svg",
  altAr: "رسمة صاروخ جدول الضرب طاير بين النجوم",
};

export function foundationArtForFolder(
  folderId: string | null | undefined
): FoundationArt | null {
  if (!folderId) return null;
  return FOUNDATION_UNIT_ART[folderId] ?? null;
}
