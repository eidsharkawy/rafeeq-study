import {
  getAllChildren,
  getChildTermState,
  getDb,
  getFolderOwnerChildId,
  libraryIdForChild,
  parentMayAccessOwner,
  setChildTermState,
  setFolderTerm,
} from "./db";
import { FOUNDATION_LIBRARY_ID, gradeLibraryId, isFoundationLibraryId } from "./grades";
import { bookVisibleToParent, getBook, updateBook } from "./homework-books";
import { normalizeTerm, type ChildTermState, type Term } from "./term-core";

/**
 * Parent term management (phase 4): classify subjects/books into a term
 * and switch students to term two. All writes are parent-scoped here;
 * the route only adds the session check. Archiving never deletes —
 * switching back restores everything exactly as it was.
 */

export interface ParentTermChild {
  id: string;
  name: string;
  grade_level: string;
  currentTerm: 1 | 2;
  showFirstTerm: boolean;
}

export interface ParentTermSubject {
  id: string;
  name: string;
  grade_level: string;
  subject_type: string;
  term: Term;
  /** Foundation subjects are always general and cannot be reclassified. */
  locked: boolean;
}

export interface ParentTermBook {
  id: string;
  title: string;
  subject_type: string;
  term: Term;
  locked: boolean;
}

export function getParentTermsView(parentId: string): {
  children: ParentTermChild[];
  subjects: ParentTermSubject[];
  books: ParentTermBook[];
} {
  const kids = getAllChildren(parentId);
  const children: ParentTermChild[] = kids.map((k) => {
    const state = getChildTermState(k.id);
    return {
      id: k.id,
      name: k.name,
      grade_level: k.grade_level,
      currentTerm: state.currentTerm,
      showFirstTerm: state.showFirstTerm,
    };
  });

  const owners = new Set<string>([FOUNDATION_LIBRARY_ID]);
  for (const k of kids) {
    owners.add(k.id);
    const lib = libraryIdForChild(k.id);
    if (lib) owners.add(lib);
  }
  const ownerList = [...owners];
  const subjects = (
    getDb()
      .prepare(
        `SELECT id, name, grade_level, subject_type, term, child_id FROM folders
         WHERE kind = 'subject' AND child_id IN (${ownerList.map(() => "?").join(",")})
         ORDER BY grade_level ASC, sort_order ASC, created_at ASC`
      )
      .all(...ownerList) as Array<{
      id: string;
      name: string;
      grade_level: string;
      subject_type: string;
      term: string;
      child_id: string;
    }>
  ).map((r) => ({
    id: r.id,
    name: r.name,
    grade_level: r.grade_level,
    subject_type: r.subject_type,
    term: isFoundationLibraryId(r.child_id) ? ("general" as Term) : normalizeTerm(r.term),
    locked: isFoundationLibraryId(r.child_id),
  }));

  const libraries = [...new Set(kids.map((k) => gradeLibraryId(k.grade_level)).filter(Boolean))] as string[];
  const bookRows = libraries.length
    ? (getDb()
        .prepare(
          `SELECT id, title, subject_type, term, library_id FROM homework_books
           WHERE library_id IN (${libraries.map(() => "?").join(",")})
           ORDER BY created_at DESC`
        )
        .all(...libraries) as Array<{
        id: string;
        title: string;
        subject_type: string;
        term: string;
        library_id: string;
      }>)
    : [];
  const books = bookRows.map((r) => ({
    id: r.id,
    title: r.title,
    subject_type: r.subject_type || "other",
    term: isFoundationLibraryId(r.library_id) ? ("general" as Term) : normalizeTerm(r.term),
    locked: isFoundationLibraryId(r.library_id),
  }));

  return { children, subjects, books };
}

export type ParentTermAction =
  | { action: "set-folder-term"; folderId: string; term: Term }
  | { action: "set-book-term"; bookId: string; term: Term }
  | { action: "start-second-term"; childId?: string; gradeLevel?: string }
  | { action: "show-first-term"; childId: string; show: boolean }
  | { action: "revert-term"; childId?: string; gradeLevel?: string };

export function applyParentTermAction(
  parentId: string,
  input: ParentTermAction
): { ok: true; affected: string[] } | { error: string; status: number } {
  const kids = getAllChildren(parentId);
  const ownChild = (id?: string) => kids.find((k) => k.id === id);
  const targetChildren = (childId?: string, gradeLevel?: string) => {
    if (childId) {
      const k = ownChild(childId);
      return k ? [k] : [];
    }
    if (gradeLevel) return kids.filter((k) => k.grade_level === gradeLevel);
    return [];
  };

  switch (input.action) {
    case "set-folder-term": {
      const owner = getFolderOwnerChildId(input.folderId);
      if (!owner || !parentMayAccessOwner(owner, parentId)) {
        return { error: "المادة دي مش من مواد أولادك", status: 403 };
      }
      if (!setFolderTerm(input.folderId, normalizeTerm(input.term))) {
        return { error: "المادة مش موجودة", status: 404 };
      }
      return { ok: true, affected: [input.folderId] };
    }
    case "set-book-term": {
      const book = getBook(input.bookId);
      if (!book) return { error: "الكتاب مش موجود", status: 404 };
      if (!bookVisibleToParent(book, parentId)) {
        return { error: "الكتاب ده مش من مكتبة صف أولادك", status: 403 };
      }
      updateBook(input.bookId, { term: normalizeTerm(input.term) });
      return { ok: true, affected: [input.bookId] };
    }
    case "start-second-term": {
      const targets = targetChildren(input.childId, input.gradeLevel);
      if (targets.length === 0) return { error: "اختار طالب أو صف من أولادك", status: 400 };
      for (const k of targets) {
        setChildTermState(k.id, { currentTerm: 2, showFirstTerm: false });
      }
      return { ok: true, affected: targets.map((k) => k.id) };
    }
    case "show-first-term": {
      const k = ownChild(input.childId);
      if (!k) return { error: "الطالب ده مش من أولادك", status: 403 };
      const state: ChildTermState = getChildTermState(k.id);
      if (state.currentTerm !== 2) {
        return { error: "الطالب لسه في الترم الأول، مفيش حاجة مؤرشفة", status: 400 };
      }
      setChildTermState(k.id, { showFirstTerm: Boolean(input.show) });
      return { ok: true, affected: [k.id] };
    }
    case "revert-term": {
      const targets = targetChildren(input.childId, input.gradeLevel);
      if (targets.length === 0) return { error: "اختار طالب أو صف من أولادك", status: 400 };
      for (const k of targets) setChildTermState(k.id, { currentTerm: 1 });
      return { ok: true, affected: targets.map((k) => k.id) };
    }
    default:
      return { error: "إجراء غير معروف", status: 400 };
  }
}
