import { estimateSmartQuizCount } from "./quiz-builder";
import type { FolderWithStats } from "./types";

/**
 * Pure logic for School-world game mode (`/school-world`).
 * No React, no DB — unit-testable and shared across server API,
 * AppProvider, Home entry card, and the SchoolWorld scene.
 */

export const DEFAULT_GAME_MODE = false;
export const SCHOOL_WORLD_ROUTE = "/school-world";
export const NORMAL_HOME_ROUTE = "/";
export const ALL_SUBJECTS_ROUTE = "/?tab=subjects";
export const SCHOOL_WORLD_FROM_PARAM = "school-world";
export const MAX_WORLD_DOORS = 8;

export interface Point {
  x: number;
  y: number;
}

export type FacingDir = "left" | "right";

export const COURTYARD_BOUNDS = {
  minX: 10,
  maxX: 90,
  minY: 64,
  maxY: 92,
} as const;

export const DEFAULT_CHARACTER_POS: Point = { x: 50, y: 82 };

/** Parse boolean gameMode from API/client input; invalid or missing => false. */
export function parseGameMode(value: unknown): boolean {
  return value === true;
}

/** Parse SQLite INTEGER (0/1) or boolean into gameMode boolean. */
export function parseGameModeDb(value: unknown): boolean {
  return value === true || value === 1;
}

/** Parse localStorage string cache into gameMode boolean. */
export function parseGameModeCache(raw: string | null | undefined): boolean {
  return raw === "true";
}

/** Per-student localStorage cache key (never shared across students). */
export function gameModeCacheKey(childId: string): string {
  return `rafiq-game-mode:${childId}`;
}

/**
 * Optimistic game-mode update with guaranteed rollback on save failure.
 * Mirrors applyStudentThemeSelection in student-themes.ts.
 */
export async function applyGameModeSelection(params: {
  previous: boolean;
  next: unknown;
  apply: (enabled: boolean) => void;
  save: (enabled: boolean) => Promise<{ ok: boolean; confirmed?: unknown }>;
  isLatest?: () => boolean;
}): Promise<{ ok: boolean; gameMode: boolean; error?: string }> {
  const normalized = parseGameMode(params.next);
  const prev = parseGameMode(params.previous);
  const latest = params.isLatest ?? (() => true);
  params.apply(normalized);
  try {
    const res = await params.save(normalized);
    if (!res.ok) throw new Error("save_failed");
    const confirmed =
      res.confirmed !== undefined ? parseGameMode(res.confirmed) : normalized;
    if (latest()) params.apply(confirmed);
    return { ok: true, gameMode: confirmed };
  } catch {
    if (latest()) params.apply(prev);
    return {
      ok: false,
      gameMode: prev,
      error: "معرفناش نحفظ وضع اللعب دلوقتي. جرّب تاني.",
    };
  }
}

export function schoolWorldFolderHref(folderId: string): string {
  return `/folder/${folderId}?from=${SCHOOL_WORLD_FROM_PARAM}`;
}

export function schoolWorldSubjectQuizHref(folderId: string): string {
  return `/play/${folderId}/subject-quiz`;
}

export function isFromSchoolWorld(fromParam: string | null | undefined): boolean {
  return fromParam === SCHOOL_WORLD_FROM_PARAM;
}

export interface WorldSubjectsResult {
  activeGrade: FolderWithStats | null;
  subjects: FolderWithStats[];
  totalSubjects: number;
  overflowCount: number;
}

/**
 * Select subjects for the school world: EVERY visible subject the student
 * has gets a classroom door — children of every top-level grade folder plus
 * top-level subject folders (foundation, duplicate-book subjects like
 * «العلوم — الامتحان» and «العلوم — الأضواء», KG and secondary alike).
 * Hidden (unselected-book) subjects stay out, matching book selection.
 * The scene pages doors in wings of MAX_WORLD_DOORS; nothing is dropped.
 */
export function selectWorldSubjects(folders: FolderWithStats[]): WorldSubjectsResult {
  const topLevel = folders.filter((f) => f.parent_id === null);
  const grades = topLevel
    .filter((f) => f.kind === "grade")
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const activeGrade = grades[0] || topLevel[0] || null;

  const seen = new Set<string>();
  const rawSubjects: FolderWithStats[] = [];
  const push = (f: FolderWithStats) => {
    if (!seen.has(f.id)) { seen.add(f.id); rawSubjects.push(f); }
  };
  for (const grade of grades) {
    folders
      .filter((f) => f.parent_id === grade.id && f.kind === "subject")
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .forEach(push);
  }
  topLevel
    .filter((f) => f.kind === "subject")
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .forEach(push);
  if (rawSubjects.length === 0 && activeGrade) push(activeGrade);

  const visible = rawSubjects.filter((f) => !f.hidden && !f.archived);
  return {
    activeGrade,
    subjects: visible,
    totalSubjects: visible.length,
    overflowCount: 0,
  };
}

/** Non-hidden direct child lessons/units of a subject folder. */
export function getSubjectLessons(
  folders: FolderWithStats[],
  subjectId: string
): FolderWithStats[] {
  return folders
    .filter((f) => f.parent_id === subjectId && !f.hidden && !f.archived)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
}

export interface ClassroomLessonLink {
  id: string;
  name: string;
  href: string;
  wordsCount: number;
  cardsCount: number;
  questionsCount: number;
  isSubjectFallback: boolean;
}

/**
 * Build lesson links inside a classroom panel.
 * If the subject has child folders, each links to `/folder/<id>?from=school-world`.
 * Otherwise falls back to the subject folder itself.
 */
export function getClassroomLessonLinks(
  folders: FolderWithStats[],
  subject: FolderWithStats
): ClassroomLessonLink[] {
  const lessons = getSubjectLessons(folders, subject.id);
  if (lessons.length > 0) {
    return lessons.map((lesson) => ({
      id: lesson.id,
      name: lesson.name,
      href: schoolWorldFolderHref(lesson.id),
      wordsCount: Number(lesson.words_count || 0),
      cardsCount: Number(lesson.cards_count || 0),
      questionsCount: Number(lesson.questions_count || 0),
      isSubjectFallback: false,
    }));
  }
  return [
    {
      id: subject.id,
      name: subject.name,
      href: schoolWorldFolderHref(subject.id),
      wordsCount: Number(subject.words_count || 0),
      cardsCount: Number(subject.cards_count || 0),
      questionsCount: Number(subject.questions_count || 0),
      isSubjectFallback: true,
    },
  ];
}

export interface ClassroomAction {
  kind: "subject-quiz" | "vocab-mcq" | "concept-cards" | "flashcards" | "open-folder";
  label: string;
  href: string;
}

/**
 * Valid existing action links for a subject classroom, mirroring the exact
 * eligibility rules in `src/app/folder/[id]/page.tsx`.
 */
export function getClassroomActions(subject: FolderWithStats): ClassroomAction[] {
  const wordsCount = Number(subject.words_count || 0);
  const cardsCount = Number(subject.cards_count || 0);
  const questionsCount = Number(subject.questions_count || 0);
  const effectiveQuizCount = estimateSmartQuizCount(
    questionsCount,
    wordsCount,
    cardsCount
  );

  const actions: ClassroomAction[] = [];

  if (effectiveQuizCount > 0) {
    actions.push({
      kind: "subject-quiz",
      label: "أسئلة المادة",
      href: schoolWorldSubjectQuizHref(subject.id),
    });
  } else if (wordsCount >= 2) {
    actions.push({
      kind: "vocab-mcq",
      label: "اختبار الكلمات",
      href: `/play/${subject.id}/vocab-mcq`,
    });
  }

  if (cardsCount > 0) {
    actions.push({
      kind: "concept-cards",
      label: "بطاقات المراجعة",
      href: `/play/${subject.id}/concept-cards`,
    });
  } else if (wordsCount >= 1) {
    actions.push({
      kind: "flashcards",
      label: "بطاقات النطق",
      href: `/play/${subject.id}/flashcards`,
    });
  }

  actions.push({
    kind: "open-folder",
    label: "افتح المادة",
    href: schoolWorldFolderHref(subject.id),
  });

  return actions;
}

/** Clamp any percentage coordinate cleanly inside the walkable courtyard bounds. */
export function clampToCourtyard(pos: Point): Point {
  const rawX = Number.isFinite(pos.x) ? pos.x : DEFAULT_CHARACTER_POS.x;
  const rawY = Number.isFinite(pos.y) ? pos.y : DEFAULT_CHARACTER_POS.y;
  return {
    x: Math.min(COURTYARD_BOUNDS.maxX, Math.max(COURTYARD_BOUNDS.minX, rawX)),
    y: Math.min(COURTYARD_BOUNDS.maxY, Math.max(COURTYARD_BOUNDS.minY, rawY)),
  };
}

export interface WalkPlan {
  target: Point;
  distance: number;
  durationMs: number;
  facing: FacingDir | null;
}

/**
 * Compute constant-speed walk target, facing direction, and duration.
 * When `reducedMotion` is true, durationMs is 0 (instant teleport).
 */
export function computeWalkPlan(
  from: Point,
  to: Point,
  options?: { speedPctPerSec?: number; reducedMotion?: boolean }
): WalkPlan {
  const start = clampToCourtyard(from);
  const target = clampToCourtyard(to);
  const dx = target.x - start.x;
  const dy = target.y - start.y;
  const distance = Math.hypot(dx, dy);
  const facing: FacingDir | null =
    dx < -0.5 ? "left" : dx > 0.5 ? "right" : null;

  if (options?.reducedMotion || distance < 0.5) {
    return { target, distance, durationMs: 0, facing };
  }
  const speed = options?.speedPctPerSec ?? 38;
  const rawMs = (distance / Math.max(1, speed)) * 1000;
  const durationMs = Math.round(Math.min(1050, Math.max(200, rawMs)));
  return { target, distance, durationMs, facing };
}

/** Keyboard step movement (Arrows + WASD) inside courtyard bounds. */
export function stepPositionByKey(
  current: Point,
  key: string,
  step = 6
): { pos: Point; facing: FacingDir | null } | null {
  const k = key.length === 1 ? key.toLowerCase() : key;
  let dx = 0;
  let dy = 0;
  let facing: FacingDir | null = null;
  if (k === "ArrowLeft" || k === "a") {
    dx = -step;
    facing = "left";
  } else if (k === "ArrowRight" || k === "d") {
    dx = step;
    facing = "right";
  } else if (k === "ArrowUp" || k === "w") {
    dy = -step;
  } else if (k === "ArrowDown" || k === "s") {
    dy = step;
  } else {
    return null;
  }
  return {
    pos: clampToCourtyard({ x: current.x + dx, y: current.y + dy }),
    facing,
  };
}

export interface DoorSlot {
  index: number;
  row: number;
  col: number;
  rowCount: number;
  colsInRow: number;
  /** Horizontal center percentage from left edge (0..100), RTL-ordered. */
  xPct: number;
  /** Courtyard standing point directly in front of this door. */
  standPoint: Point;
}

const ROW_SLOTS_LTR: Record<number, readonly number[]> = {
  1: [50],
  2: [33, 67],
  3: [22, 50, 78],
  4: [15.5, 38.5, 61.5, 84.5],
};

/**
 * Compute door positions for 1..8 subjects inside the school building facade.
 * In RTL (`dir="rtl"`), column 0 renders on the right, so `xPct` mirrors LTR
 * (`100 - ltrPct`) so the character walks directly beneath the tapped door.
 */
export function computeDoorLayout(rawCount: number): DoorSlot[] {
  const count = Math.max(0, Math.min(MAX_WORLD_DOORS, Math.floor(rawCount)));
  if (count === 0) return [];

  const rowCount = count <= 4 ? 1 : 2;
  const topCols = rowCount === 1 ? count : Math.ceil(count / 2);
  const bottomCols = rowCount === 1 ? 0 : count - topCols;
  const rows = rowCount === 1 ? [topCols] : [topCols, bottomCols];

  const slots: DoorSlot[] = [];
  let idx = 0;
  for (let row = 0; row < rows.length; row++) {
    const colsInRow = rows[row];
    const ltrPositions = ROW_SLOTS_LTR[colsInRow] || ROW_SLOTS_LTR[4];
    for (let col = 0; col < colsInRow; col++) {
      // RTL order: col 0 is rightmost
      const xPct = Number((100 - ltrPositions[col]).toFixed(1));
      const standY = rowCount === 1 ? 68 : row === 0 ? 66 : 70;
      slots.push({
        index: idx++,
        row,
        col,
        rowCount,
        colsInRow,
        xPct,
        standPoint: clampToCourtyard({ x: xPct, y: standY }),
      });
    }
  }
  return slots;
}
