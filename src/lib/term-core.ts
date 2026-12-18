/**
 * Term (الترم) core — pure helpers shared by server and client.
 *
 * A subject book / library PDF carries a term: first (الترم الأول),
 * second (الترم الثاني) or general (عام — foundation & year-round content,
 * never archived). Archiving is visibility only: when the parent starts
 * term two for a student, first-term content disappears from that
 * student's subjects, library, search, today's tasks, study plans,
 * mistake notebook and game — nothing is deleted and points/XP/history
 * are untouched. The parent can temporarily re-show term one for
 * revision, or cancel the switch entirely. No date ever switches a term
 * automatically; only the parent's button does.
 */

export type Term = "first" | "second" | "general";

export const TERMS: readonly Term[] = ["first", "second", "general"];

export const TERM_LABELS: Record<Term, string> = {
  first: "الترم الأول",
  second: "الترم الثاني",
  general: "عام — طول السنة",
};

/** Short badge label for cards. */
export const TERM_BADGES: Record<Term, string> = {
  first: "ترم أول",
  second: "ترم ثانٍ",
  general: "عام",
};

export function normalizeTerm(raw: unknown): Term {
  const v = String(raw || "").trim();
  return (TERMS as readonly string[]).includes(v) ? (v as Term) : "first";
}

export interface ChildTermState {
  /** 1 until the parent presses «بدء الترم الثاني», then 2. */
  currentTerm: 1 | 2;
  /** Temporary «إظهار الترم الأول» for revision while in term two. */
  showFirstTerm: boolean;
}

export const DEFAULT_TERM_STATE: ChildTermState = { currentTerm: 1, showFirstTerm: false };

export function normalizeTermState(
  currentTerm: unknown,
  showFirstTerm: unknown
): ChildTermState {
  return {
    currentTerm: Number(currentTerm) === 2 ? 2 : 1,
    showFirstTerm: Number(showFirstTerm) === 1 || showFirstTerm === true,
  };
}

/**
 * Is content of this term archived (hidden) for a student in this state?
 * - general: never archived (foundation / year-round).
 * - Before the switch (term 1): nothing is archived yet; first- and
 *   second-term content are both visible, grouped under their headings,
 *   so the parent can prepare term-two books early.
 * - After «بدء الترم الثاني»: first-term content is archived unless the
 *   parent temporarily re-shows it («إظهار الترم الأول»).
 */
export function isTermArchived(term: Term, state: ChildTermState): boolean {
  if (term === "general") return false;
  if (state.currentTerm === 1) return false;
  return term === "first" && !state.showFirstTerm;
}

/** Group items by term in display order: first, second, general (empty groups dropped). */
export function groupByTerm<T>(
  items: readonly T[],
  termOf: (item: T) => Term
): Array<{ term: Term; label: string; items: T[] }> {
  return TERMS.map((term) => ({
    term,
    label: TERM_LABELS[term],
    items: items.filter((i) => termOf(i) === term),
  })).filter((g) => g.items.length > 0);
}
