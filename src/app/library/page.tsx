"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { BookOpen, BookOpenCheck, Download, ExternalLink, FileUp, Loader2, Library, MoreVertical, NotebookPen, Pencil, Trash2, X, Save } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { LibraryBookCover } from "@/components/LibraryBookCover";
import { RetryCard } from "@/components/RetryCard";
import { MAX_BOOK_MB, uploadBookPdf } from "@/lib/book-upload-client";
import { SUBJECT_LABELS, type HwBook } from "@/lib/homework-client";
import { groupByTerm, normalizeTerm, TERM_BADGES } from "@/lib/term-core";
import "../mobile-screens.css";

const SUBJECT_ORDER = ["arabic", "english", "math", "science", "social", "religion", "other"];
const SUBJECT_COLORS: Record<string, string> = {
  arabic: "#B85C38",
  english: "#2457A7",
  math: "#6D28D9",
  science: "#146B5E",
  social: "#9A6B16",
  religion: "#0F766E",
  other: "#5C6370",
};

/**
 * «المكتبة» as compact visual book rows: on a phone exactly one short
 * horizontal book per row (Abu Hazem's standing rule — cover thumb +
 * two-line clamped title + small meta + small «افتح»), two/three
 * columns on a tablet. Long file names clamp visually; the full title
 * stays in `title`/aria-labels.
 */
export default function LibraryPage() {
  const { activeChild } = useApp();
  const [books, setBooks] = useState<HwBook[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState<{ file: File; title: string; subject: string } | null>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const [editing, setEditing] = useState<{ id: string; title: string; subject: string; first: string } | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const fetchBooks = useCallback(
    () =>
      fetch("/api/books", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((j) => (j.books || []) as HwBook[]),
    []
  );

  const load = useCallback(() => {
    setFailed(false);
    fetchBooks()
      .then((books) => setBooks(books))
      .catch(() => setFailed(true));
  }, [fetchBooks]);

  const childKey = activeChild?.id ?? "";
  const [prevChildKey, setPrevChildKey] = useState(childKey);
  if (prevChildKey !== childKey) {
    setPrevChildKey(childKey);
    setFailed(false);
  }

  useEffect(() => {
    let cancelled = false;
    fetchBooks()
      .then((books) => {
        if (!cancelled) setBooks(books);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchBooks, activeChild?.id]);

  useEffect(() => {
    if (!menuId) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest("[data-book-menu]")) setMenuId(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuId(null);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuId]);

  // Library organized by term first (الترم الأول / الترم الثاني / عام),
  // then by subject inside each term. Archived-term books never arrive
  // here for a student (the API filters them); parents see all terms.
  const termGroups = useMemo(
    () =>
      groupByTerm(books || [], (b) => normalizeTerm(b.term)).map((g) => {
        const m = new Map<string, HwBook[]>();
        for (const b of g.items) {
          const k = b.subject_type || "other";
          m.set(k, [...(m.get(k) || []), b]);
        }
        return {
          ...g,
          subjectGroups: [...m.entries()].sort(
            (a, b) => SUBJECT_ORDER.indexOf(a[0]) - SUBJECT_ORDER.indexOf(b[0])
          ),
        };
      }),
    [books]
  );

  const pick = (file: File | undefined) => {
    setMsg("");
    if (!file) return;
    if (file.type && file.type !== "application/pdf") return setMsg("اختار ملف PDF");
    if (file.size > MAX_BOOK_MB * 1024 * 1024) return setMsg(`الكتاب أكبر من ${MAX_BOOK_MB} ميجابايت`);
    setPending({ file, title: file.name.replace(/\.pdf$/i, "").slice(0, 120) || "كتاب", subject: "arabic" });
  };

  const upload = async () => {
    if (!pending) return;
    setPct(0);
    const res = await uploadBookPdf(
      pending.file,
      { title: pending.title.trim() || "كتاب", subject: pending.subject, name: pending.file.name },
      setPct
    );
    setPct(null);
    if (!res.ok) return setMsg(res.error || "معرفناش نرفع الكتاب");
    setPending(null);
    load();
  };

  const saveEdit = async () => {
    if (!editing) return;
    const first = Math.round(Number(editing.first));
    const body: Record<string, unknown> = { title: editing.title, subject_type: editing.subject };
    if (Number.isFinite(first) && first >= 1) body.page_offset = first - 1;
    const r = await fetch(`/api/books/${editing.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) setMsg((await r.json().catch(() => ({}))).error || "معرفناش نحفظ التعديل");
    setEditing(null);
    load();
  };

  const remove = async (b: HwBook) => {
    if (!window.confirm(`تحذف كتاب «${b.title}» من المكتبة؟ (الواجبات اللي اتعملت منه هتفضل)`)) return;
    const r = await fetch(`/api/books/${b.id}`, { method: "DELETE" });
    if (!r.ok) setMsg((await r.json().catch(() => ({}))).error || "معرفناش نحذف الكتاب");
    load();
  };

  return (
    <AppShell>
      <div className="ms-page">
      <section className="tactile-card ms-lib-head">
        <div className="ms-head">
          <span className="ms-head-icon" aria-hidden="true">
            <Library className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h1 className="ms-head-title ms-clamp2">
              كتب {activeChild?.grade_level ? activeChild.grade_level : "الصف"}
            </h1>
            <p className="ms-head-sub">افتح كتابك، نزّله، أو حل واجب من صفحاته</p>
          </div>
        </div>
        <div className="ms-lib-actions">
          <Link
            href="/my-books"
            data-testid="my-books-link-library"
            className="tactile-btn tactile-btn-teal ms-lib-btn"
          >
            <BookOpenCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>اختيار كتبي</span>
          </Link>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={pct !== null}
            className="tactile-btn tactile-btn-primary ms-lib-btn disabled:opacity-60"
          >
            {pct !== null ? <Loader2 className="w-4 h-4 shrink-0 animate-spin" /> : <FileUp className="w-4 h-4 shrink-0" />}
            <span>{pct !== null ? `بيرفع ${pct}%` : "ضيف كتاب PDF"}</span>
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        {pending && (
          <div className="ms-panel space-y-3">
            <div className="text-xs font-bold text-[var(--ink-muted)] [overflow-wrap:anywhere]">
              {pending.file.name} — {(pending.file.size / (1024 * 1024)).toFixed(1)} ميجا
            </div>
            <div className="flex flex-wrap gap-3">
              <label className="flex flex-col gap-1 text-xs font-bold text-[var(--ink-muted)] flex-1 min-w-0 basis-[180px]">
                <span>اسم الكتاب</span>
                <input
                  value={pending.title}
                  maxLength={120}
                  onChange={(e) => setPending({ ...pending, title: e.target.value })}
                  className="ms-field"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-bold text-[var(--ink-muted)]">
                <span>المادة</span>
                <select
                  value={pending.subject}
                  onChange={(e) => setPending({ ...pending, subject: e.target.value })}
                  className="ms-field"
                >
                  {SUBJECT_ORDER.map((s) => (
                    <option key={s} value={s}>
                      {s === "other" ? "مادة تانية" : SUBJECT_LABELS[s]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={upload}
                disabled={pct !== null}
                className="tactile-btn tactile-btn-teal ms-lib-btn disabled:opacity-60"
              >
                {pct !== null ? <Loader2 className="w-4 h-4 shrink-0 animate-spin" /> : <FileUp className="w-4 h-4 shrink-0" />}
                <span>{pct !== null ? `بيرفع ${pct}%` : "احفظ في المكتبة"}</span>
              </button>
              <button
                type="button"
                onClick={() => setPending(null)}
                disabled={pct !== null}
                className="tactile-btn tactile-btn-soft ms-lib-btn disabled:opacity-60"
              >
                <X className="w-4 h-4 shrink-0" aria-hidden="true" /> إلغاء
              </button>
            </div>
          </div>
        )}
        {msg && (
          <div role="alert" className="ms-alert">
            {msg}
          </div>
        )}
      </section>

      {failed ? (
        <RetryCard title="المكتبة" onRetry={load} />
      ) : books === null ? (
        <div className="h-28 rounded-3xl bg-[var(--bg-recessed)] animate-pulse" />
      ) : books.length === 0 ? (
        <div className="tactile-card rounded-3xl p-8 text-center text-sm font-bold text-[var(--ink-muted)]">
          لسه مفيش كتب في مكتبة الصف. ضيف أول كتاب PDF 📚
        </div>
      ) : (
        <div className="space-y-5 pb-4">
          {termGroups.map((tg) => (
          <div key={tg.term} className="space-y-5">
          {termGroups.length > 1 && (
            <h2 className="ms-section-head" style={{ fontSize: 16 }} data-testid={`library-term-${tg.term}`}>
              {tg.label}
            </h2>
          )}
          {tg.subjectGroups.map(([subj, list]) => (
            <section key={`${tg.term}-${subj}`} className="space-y-2.5">
              <h2 className="ms-section-head" style={{ color: SUBJECT_COLORS[subj] || "var(--ink-muted)" }}>
                <BookOpen className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                <span className="truncate">{subj === "other" ? "كتب تانية" : SUBJECT_LABELS[subj] || "كتب تانية"}</span>
                <span className="ms-count">{list.length}</span>
              </h2>
              <div className="ms-book-grid">
                {list.map((b) => (
                  <div key={b.id} className="tactile-card ms-book">
                    <LibraryBookCover
                      bookId={b.id}
                      title={b.title}
                      subjectLabel={subj === "other" ? "كتب تانية" : SUBJECT_LABELS[subj] || "كتب تانية"}
                      color={SUBJECT_COLORS[subj] || "#5C6370"}
                      single
                    />
                    <div className="ms-book-main">
                      {editing?.id === b.id ? (
                        <div className="space-y-2">
                          <input
                            value={editing.title}
                            maxLength={120}
                            onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                            className="ms-field"
                          />
                          <div className="flex flex-wrap gap-2 items-center">
                            <select
                              value={editing.subject}
                              onChange={(e) => setEditing({ ...editing, subject: e.target.value })}
                              className="ms-field" style={{ width: "auto" }}
                            >
                              {SUBJECT_ORDER.map((s) => (
                                <option key={s} value={s}>
                                  {s === "other" ? "مادة تانية" : SUBJECT_LABELS[s]}
                                </option>
                              ))}
                            </select>
                            <label className="flex items-center gap-1 text-xs font-bold text-[var(--ink-muted)]">
                              <span>صفحة 1 في الكتاب = صفحة الملف</span>
                              <input
                                type="number"
                                min={1}
                                value={editing.first}
                                onChange={(e) => setEditing({ ...editing, first: e.target.value })}
                                className="ms-field text-center" style={{ width: 64 }}
                              />
                            </label>
                          </div>
                          <div className="flex gap-2">
                            <button type="button" onClick={saveEdit} className="tactile-btn tactile-btn-teal ms-book-btn">
                              <Save className="w-4 h-4 shrink-0" aria-hidden="true" /> حفظ
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditing(null)}
                              aria-label="إلغاء"
                              className="tactile-btn tactile-btn-soft ms-book-btn"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="min-w-0">
                            <div className="ms-book-title ms-clamp2" title={b.title}>{b.title}</div>
                            <div className="ms-book-meta">
                              {b.page_count} صفحة • {b.size_mb} ميجا • {TERM_BADGES[normalizeTerm(b.term)]}
                            </div>
                          </div>
                          <div className="rafiq-library-actions ms-book-actions" data-book-menu>
                            <a
                              href={`/api/books/${b.id}/file`}
                              target="_blank"
                              rel="noopener"
                              aria-label={`افتح ${b.title}`}
                              className="tactile-btn tactile-btn-primary ms-book-btn ms-book-open"
                            >
                              <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>افتح</span>
                            </a>
                            <a
                              href={`/api/books/${b.id}/file?download=1`}
                              aria-label={`نزّل ${b.title}`}
                              title="نزّل"
                              className="tactile-btn tactile-btn-soft ms-book-btn"
                            >
                              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span className="md:hidden">نزّل</span>
                            </a>
                            <button
                              type="button"
                              aria-label={`المزيد عن ${b.title}`}
                              aria-haspopup="menu"
                              aria-expanded={menuId === b.id}
                              onClick={() => setMenuId(menuId === b.id ? null : b.id)}
                              className="tactile-btn tactile-btn-soft ms-book-btn"
                            >
                              <MoreVertical className="w-4 h-4" aria-hidden="true" />
                            </button>
                            {menuId === b.id && (
                              <div role="menu" className="ms-book-menu">
                                <Link
                                  href={`/homework?book=${encodeURIComponent(b.id)}`}
                                  role="menuitem"
                                  onClick={() => setMenuId(null)}
                                  className="ms-book-menu-item"
                                >
                                  <NotebookPen className="w-4 h-4 shrink-0" aria-hidden="true" /> حل واجب منه
                                </Link>
                                {b.can_manage && (
                                  <>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setMenuId(null);
                                        setEditing({ id: b.id, title: b.title, subject: b.subject_type || "other", first: String((b.page_offset || 0) + 1) });
                                      }}
                                      className="ms-book-menu-item"
                                    >
                                      <Pencil className="w-4 h-4 shrink-0" aria-hidden="true" /> تعديل
                                    </button>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setMenuId(null);
                                        remove(b);
                                      }}
                                      className="ms-book-menu-item ms-book-menu-danger"
                                    >
                                      <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" /> حذف
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
          </div>
          ))}
        </div>
      )}
      </div>
    </AppShell>
  );
}
