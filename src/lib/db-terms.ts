/**
 * Term state and term-archiving data access (phase 4), extracted from db.ts (Wonder audit A7, round 3).
 * db.ts re-exports every function here, so existing imports from
 * "@/lib/db" keep working unchanged. This module must only depend on
 * getDb/types and pure helpers — never on db.ts internals.
 */
import { getAllFoldersRaw, getDb, getHiddenFolderIds, invalidateFoldersCache } from "./db";
import { isFoundationLibraryId } from "./grades";
import { isTermArchived, normalizeTerm, normalizeTermState, type ChildTermState, type Term } from "./term-core";
import type { Folder } from "./types";

// ---------------------------------------------------------------- terms & archiving (phase 4)
//
// Archiving is visibility only, per student: after the parent starts term
// two, first-term subjects (and everything under them) are hidden from
// that student everywhere content is listed — subjects, library, search,
// today's tasks, study plans, mistake notebook, game. Nothing is deleted
// and points/XP/competition/honor/history/certificates/progress are never
// touched. «اختيار كتبي» hidden rows are a separate, independent choice:
// un-archiving never un-hides a book the student unchecked, and vice versa.

export function getChildTermState(childId: string): ChildTermState {
  const row = getDb()
    .prepare("SELECT current_term, show_first_term FROM children WHERE id = ?")
    .get(childId) as { current_term: number; show_first_term: number } | undefined;
  return normalizeTermState(row?.current_term, row?.show_first_term);
}

/** Parent-only state change (enforced by the API route). Returns the new state. */
export function setChildTermState(
  childId: string,
  patch: Partial<ChildTermState>
): ChildTermState {
  const next = { ...getChildTermState(childId), ...patch };
  if (next.currentTerm === 1) next.showFirstTerm = false;
  getDb()
    .prepare("UPDATE children SET current_term = ?, show_first_term = ? WHERE id = ?")
    .run(next.currentTerm, next.showFirstTerm ? 1 : 0, childId);
  return next;
}

/**
 * Effective term of every folder in a list: foundation content and grade
 * folders are always general; a unit inherits its subject book's term;
 * a subject carries its own. (Units keep a stored term too, used only
 * when a unit has no subject ancestor.)
 */
export function effectiveFolderTerms(
  folders: Array<Pick<Folder, "id" | "parent_id" | "child_id" | "kind"> & { term?: string }>
): Map<string, Term> {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const out = new Map<string, Term>();
  const resolve = (f: (typeof folders)[number], guard: Set<string>): Term => {
    const hit = out.get(f.id);
    if (hit) return hit;
    let term: Term;
    if (isFoundationLibraryId(f.child_id) || f.kind === "grade") {
      term = "general";
    } else if (f.kind === "subject") {
      term = normalizeTerm(f.term);
    } else {
      const parent = f.parent_id ? byId.get(f.parent_id) : undefined;
      term =
        parent && !guard.has(parent.id)
          ? resolve(parent, new Set([...guard, f.id]))
          : normalizeTerm(f.term);
      // A unit directly under a grade folder keeps its own term.
      if (parent?.kind === "grade") term = normalizeTerm(f.term);
    }
    out.set(f.id, term);
    return term;
  };
  for (const f of folders) resolve(f, new Set());
  return out;
}

/** Folder ids archived for this student by the term switch (descendants included via inheritance). */
export function archivedFolderIds(childId: string): Set<string> {
  const state = getChildTermState(childId);
  if (state.currentTerm === 1) return new Set();
  const folders = getAllFoldersRaw(childId);
  const terms = effectiveFolderTerms(folders);
  const out = new Set<string>();
  for (const f of folders) {
    if (isTermArchived(terms.get(f.id) || "first", state)) out.add(f.id);
  }
  return out;
}

/** Classify a subject folder (or standalone unit) into a term. Foundation/grade stay general. */
export function setFolderTerm(folderId: string, term: Term): boolean {
  const row = getDb()
    .prepare("SELECT child_id, kind FROM folders WHERE id = ?")
    .get(folderId) as { child_id: string; kind: string } | undefined;
  if (!row) return false;
  const effective: Term =
    isFoundationLibraryId(row.child_id) || row.kind === "grade" ? "general" : term;
  getDb().prepare("UPDATE folders SET term = ? WHERE id = ?").run(effective, folderId);
  invalidateFoldersCache();
  return true;
}

/**
 * Folder ids effectively hidden for a child: directly hidden folders plus
 * every descendant below them, plus (by default) term-archived folders.
 * Single source for search / weak words / due words / library filtering
 * so an unchecked or archived book never leaks through a unit.
 * Pass includeArchived=false for the «اختيار كتبي» choice alone (the
 * subjects page shows those behind its own toggle, archived never).
 */
export function effectiveHiddenFolderIds(
  childId: string,
  options?: { includeArchived?: boolean }
): Set<string> {
  const direct = new Set(getHiddenFolderIds(childId));
  const out = new Set<string>();
  if (direct.size > 0) {
    const all = getAllFoldersRaw(childId);
    const byParent = new Map<string, string[]>();
    for (const f of all) {
      if (!f.parent_id) continue;
      const list = byParent.get(f.parent_id) || [];
      list.push(f.id);
      byParent.set(f.parent_id, list);
    }
    const queue = [...direct];
    while (queue.length) {
      const id = queue.shift()!;
      if (out.has(id)) continue;
      out.add(id);
      for (const c of byParent.get(id) || []) queue.push(c);
    }
  }
  if (options?.includeArchived !== false) {
    for (const id of archivedFolderIds(childId)) out.add(id);
  }
  return out;
}

/** SQL fragment excluding effectively-hidden folders on `column` ('' when none). */
export function hiddenFolderExclusion(
  childId: string | null | undefined,
  column: string
): { clause: string; params: string[] } {
  if (!childId) return { clause: "", params: [] };
  const ids = [...effectiveHiddenFolderIds(childId)];
  if (ids.length === 0) return { clause: "", params: [] };
  return { clause: ` AND ${column} NOT IN (${ids.map(() => "?").join(",")})`, params: ids };
}
