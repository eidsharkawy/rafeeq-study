/**
 * Pure helpers for organizing folder pages into responsive tabs, inner summary steps,
 * and paginated card/word lists without long vertical scrolling on phone/iPad/desktop.
 */

export type FolderTabId = "study" | "practice" | "cards" | "sources";

export type SummarySectionId =
  | "sum-idea"
  | "sum-vocab"
  | "sum-rules"
  | "sum-examples"
  | "sum-mistakes"
  | "sum-check";

export interface FolderTabsInput {
  isUnit: boolean;
  hasChildren: boolean;
  hasWords: boolean;
  hasCards: boolean;
  hasQuestions: boolean;
  hasPages: boolean;
  hasMedia: boolean;
  isScienceLeaf: boolean;
  canManageMedia: boolean;
  canAddSources: boolean;
  canUploadLectures: boolean;
  sourcesCount: number;
}

/** Returns only the folder tabs relevant to the folder's content & permissions. */
export function computeAvailableFolderTabs(input: FolderTabsInput): FolderTabId[] {
  const tabs: FolderTabId[] = [];
  if (
    (input.isUnit && (!input.hasChildren || input.hasWords || input.hasCards || input.hasQuestions)) ||
    input.hasMedia ||
    input.isScienceLeaf
  ) {
    tabs.push("study");
  }
  if (input.hasWords || input.hasCards || input.hasQuestions || input.hasPages) {
    tabs.push("practice");
  }
  if (input.hasWords || input.hasCards) {
    tabs.push("cards");
  }
  if (input.canAddSources || input.canUploadLectures || input.canManageMedia || input.sourcesCount > 0) {
    tabs.push("sources");
  }
  return tabs;
}

const VALID_FOLDER_TABS: readonly FolderTabId[] = ["study", "practice", "cards", "sources"];

/** Picks the initial folder tab honoring URL intents (`?add=1`, `?tab=...`, `?pages=...`). */
export function resolveInitialFolderTab(
  available: FolderTabId[],
  opts: { addParam?: boolean; hasPagesParam?: boolean; tabParam?: string | null } = {}
): FolderTabId | null {
  if (available.length === 0) return null;
  if (opts.addParam && available.includes("sources")) return "sources";
  const candidate = (opts.tabParam || "").trim() as FolderTabId;
  if (VALID_FOLDER_TABS.includes(candidate) && available.includes(candidate)) {
    return candidate;
  }
  if (opts.hasPagesParam && available.includes("practice")) return "practice";
  if (available.includes("study")) return "study";
  return available[0];
}

/** Ordered inner tabs inside the lesson summary panel. */
export function getSummaryTabOrder(opts: {
  hasVocab: boolean;
  hasMistakes: boolean;
}): SummarySectionId[] {
  return [
    "sum-idea",
    ...(opts.hasVocab ? (["sum-vocab"] as const) : []),
    "sum-rules",
    "sum-examples",
    ...(opts.hasMistakes ? (["sum-mistakes"] as const) : []),
    "sum-check",
  ];
}

/** Computes previous/next inner summary section for mobile/tablet step navigation. */
export function getAdjacentSummaryTabs(
  order: SummarySectionId[],
  active: SummarySectionId
): {
  index: number;
  total: number;
  prev: SummarySectionId | null;
  next: SummarySectionId | null;
} {
  const idx = order.indexOf(active);
  const safeIdx = idx >= 0 ? idx : 0;
  return {
    index: safeIdx,
    total: order.length,
    prev: safeIdx > 0 ? order[safeIdx - 1] : null,
    next: safeIdx + 1 < order.length ? order[safeIdx + 1] : null,
  };
}

export const DEFAULT_CARDS_BATCH = 12;

/** Advances visible card/word count by one batch without exceeding total length. */
export function nextVisibleCount(
  current: number,
  total: number,
  step = DEFAULT_CARDS_BATCH
): number {
  const safeStep = Math.max(1, step);
  const safeCur = Math.max(0, current);
  return Math.min(Math.max(0, total), safeCur + safeStep);
}
