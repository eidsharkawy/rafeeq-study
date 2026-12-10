/**
 * منطق «مطاردة الفأر ومشرط الشرير القط» — حسابات صافية قابلة للاختبار.
 *
 * مشرط القط يقوى مع حجم مجموعة الأسئلة: كل ما الأسئلة تكتر، الشرير
 * يكبر ودمه يزيد وضربته توجع أكتر، والمكافأة تكبر معاه.
 * الفأر لو دمه خلص ما بيخسرش: بيقوم تاني بنص دمه ويكمل.
 */

export interface VillainTier {
  tier: number;
  /** الاسم الأساسي الثابت في كل المستويات */
  name: string;
  /** لقب المستوى (يظهر كشارة جنب الاسم، مش بديل عنه) */
  title: string;
  /** لون جسم الشرير */
  color: string;
  dark: string;
  /** ضرر ضربة الشرير على رفيق عند الإجابة الغلط */
  hitDamage: number;
  /** مكافأة XP عند هزيمة الشرير */
  rewardXp: number;
}

export const VILLAIN_TIERS: VillainTier[] = [
  { tier: 1, name: "مشرط الشرير", title: "قط الكسل", color: "#7A4FB5", dark: "#5E3A8C", hitDamage: 15, rewardXp: 15 },
  { tier: 2, name: "مشرط الشرير", title: "قط النسيان", color: "#2457A7", dark: "#1B427E", hitDamage: 20, rewardXp: 20 },
  { tier: 3, name: "مشرط الشرير", title: "قط التشتت الشرس", color: "#C93B3B", dark: "#9E2B2B", hitDamage: 25, rewardXp: 25 },
  { tier: 4, name: "مشرط الشرير", title: "ملك القطط الشريرين", color: "#3A3F4A", dark: "#23262E", hitDamage: 30, rewardXp: 30 },
];

/** مستوى الشرير حسب عدد أسئلة المجموعة. */
export function villainForTotal(total: number): VillainTier {
  if (total <= 5) return VILLAIN_TIERS[0];
  if (total <= 10) return VILLAIN_TIERS[1];
  if (total <= 20) return VILLAIN_TIERS[2];
  return VILLAIN_TIERS[3];
}

export const RAFIQ_MAX_HP = 100;
/** ضرر خبطة الفأر بالمطرقة عند الإجابة الصح. */
export const RAFIQ_HIT_DAMAGE = 20;

/**
 * دم الشرير: يحتاج إجابات صح بعدد ٦٠٪ من الأسئلة تقريباً عشان يموت
 * قبل نهاية المجموعة، بحد أدنى ضربتين وحد أقصى عدد الأسئلة نفسه.
 */
export function villainMaxHp(total: number): number {
  const hitsNeeded = Math.min(Math.max(Math.ceil(total * 0.6), 2), Math.max(total, 1));
  return hitsNeeded * RAFIQ_HIT_DAMAGE;
}

export interface BattleState {
  rafiqHp: number;
  villainHp: number;
  villainMaxHp: number;
  /** الشرير مات وكسبنا المعركة */
  won: boolean;
  /** كم مرة رفيق وقع وقام تاني */
  revives: number;
}

export function initialBattle(total: number): BattleState {
  const max = villainMaxHp(total);
  return { rafiqHp: RAFIQ_MAX_HP, villainHp: max, villainMaxHp: max, won: false, revives: 0 };
}

/**
 * تطبيق إجابة واحدة على حالة المعركة.
 * صح: مشرط ياخد خبطة مطرقة. غلط: الفأر ياخد خبطة مخلب، ولو دمه خلص يقوم
 * بنص دمه ويكمل — مفيش خسارة ولا وقوف أبداً.
 * بعد الفوز الحالة بتثبت (المكافأة مرة واحدة).
 */
export function applyBattleAnswer(state: BattleState, correct: boolean, villain: VillainTier): BattleState {
  if (state.won) return state;
  if (correct) {
    const villainHp = Math.max(0, state.villainHp - RAFIQ_HIT_DAMAGE);
    return { ...state, villainHp, won: villainHp === 0 };
  }
  const rafiqHp = state.rafiqHp - villain.hitDamage;
  if (rafiqHp <= 0) {
    return { ...state, rafiqHp: Math.round(RAFIQ_MAX_HP / 2), revives: state.revives + 1 };
  }
  return { ...state, rafiqHp };
}

/** مكافأة XP حسب مستوى الشرير (تُستخدم في السيرفر أيضاً). */
export function battleRewardXp(tier: number): number {
  const found = VILLAIN_TIERS.find((v) => v.tier === tier);
  return found ? found.rewardXp : VILLAIN_TIERS[0].rewardXp;
}
