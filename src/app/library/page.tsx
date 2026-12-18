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

  const load = useCallback(() => {
    setFailed(false);
    fetch("/api/books", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setBooks(j.books || []))
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    load();
  }, [load, activeChild?.id]);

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
      <section className="tactile-card rounded-3xl p-4 sm:p-8 mb-4 sm:mb-6">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#146B5E]/10 text-[#146B5E] text-xs font-bold mb-2">
          <Library className="w-3.5 h-3.5" />
          <span>المكتبة</span>
        </div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-3xl font-extrabold text-[#1F242B] [overflow-wrap:anywhere]">
              كتب {activeChild?.grade_level ? activeChild.grade_level : "الصف"}
            </h1>
            <p className="text-[13px] sm:text-sm text-[#5C6370] leading-relaxed mt-1.5">
              كل كتاب PDF بيترفع بيتحفظ هنا مرة واحدة لطلاب نفس الصف، وكل طالب يختار من «اختيار كتبي» الكتب اللي تظهر عنده. تقدر تفتح كتابك أو تنزّله، أو تحل واجب من صفحاته على طول.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 min-w-0 max-w-full">
          <Link
            href="/my-books"
            data-testid="my-books-link-library"
            className="tactile-btn tactile-btn-teal min-h-[48px] px-4 sm:px-5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2"
          >
            <BookOpenCheck className="w-4 h-4" aria-hidden="true" />
            <span>اختيار كتبي</span>
          </Link>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={pct !== null}
            className="tactile-btn tactile-btn-primary min-h-[48px] px-4 sm:px-5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer shrink-0"
          >
            {pct !== null ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
            <span>{pct !== null ? `بيرفع ${pct}%` : "ضيف كتاب PDF"}</span>
          </button>
          </div>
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
          <div className="mt-4 rounded-2xl border-2 border-[#E4D9C8] bg-[#FAF6EE] p-3 sm:p-4 space-y-3">
            <div className="text-xs font-bold text-[#5C6370] [overflow-wrap:anywhere]">
              {pending.file.name} — {(pending.file.size / (1024 * 1024)).toFixed(1)} ميجا
            </div>
            <div className="flex flex-wrap gap-3">
              <label className="flex flex-col gap-1 text-xs font-bold text-[#5C6370] flex-1 min-w-0 basis-[180px]">
                <span>اسم الكتاب</span>
                <input
                  value={pending.title}
                  maxLength={120}
                  onChange={(e) => setPending({ ...pending, title: e.target.value })}
                  className="min-h-[48px] rounded-xl border-2 border-[#E4D9C8] bg-[#FFFDF9] px-3 text-base font-bold text-[#1F242B] focus:outline-none focus:border-[#C44A20]"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-bold text-[#5C6370]">
                <span>المادة</span>
                <select
                  value={pending.subject}
                  onChange={(e) => setPending({ ...pending, subject: e.target.value })}
                  className="min-h-[48px] rounded-xl border-2 border-[#E4D9C8] bg-[#FFFDF9] px-3 text-base font-bold text-[#1F242B]"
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
                className="tactile-btn tactile-btn-teal min-h-[48px] px-5 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {pct !== null ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
                <span>{pct !== null ? `بيرفع ${pct}%` : "احفظ في المكتبة"}</span>
              </button>
              <button
                type="button"
                onClick={() => setPending(null)}
                disabled={pct !== null}
                className="tactile-btn tactile-btn-soft min-h-[48px] px-4 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-60 inline-flex items-center gap-2"
              >
                <X className="w-4 h-4" aria-hidden="true" /> إلغاء
              </button>
            </div>
          </div>
        )}
        {msg && (
          <div role="alert" className="mt-4 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 px-4 py-3 text-sm font-bold text-[#A12F2F]">
            {msg}
          </div>
        )}
      </section>

      {failed ? (
        <RetryCard title="المكتبة" onRetry={load} />
      ) : books === null ? (
        <div className="h-32 rounded-3xl bg-[#F2EADB] animate-pulse" />
      ) : books.length === 0 ? (
        <div className="tactile-card rounded-3xl p-8 text-center text-sm text-[#5C6370]">
          لسه مفيش كتب في مكتبة الصف. ضيف أول كتاب PDF 📚
        </div>
      ) : (
        <div className="space-y-5 sm:space-y-7 pb-[104px] xl:pb-[72px]">
          {termGroups.map((tg) => (
          <div key={tg.term} className="space-y-5 sm:space-y-7">
          {termGroups.length > 1 && (
            <h2 className="text-lg sm:text-xl font-extrabold text-[#146B5E]" data-testid={`library-term-${tg.term}`}>
              {tg.label}
            </h2>
          )}
          {tg.subjectGroups.map(([subj, list]) => (
            <section key={`${tg.term}-${subj}`}>
              <h2 className="text-base sm:text-lg font-extrabold mb-2 sm:mb-3 flex items-center gap-2" style={{ color: SUBJECT_COLORS[subj] || "#5C6370" }}>
                <BookOpen className="w-5 h-5" />
                <span>{subj === "other" ? "كتب تانية" : SUBJECT_LABELS[subj] || "كتب تانية"}</span>
                <span className="text-xs font-bold text-[#5C6370]">({list.length})</span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-[10px] sm:gap-[12px] items-stretch">
                {list.map((b) => {
                  const single = list.length === 1;
                  return (
                  <div key={b.id} className={`tactile-card rounded-2xl p-[10px] sm:p-[12px] flex flex-row gap-[10px] min-w-0 h-full ${single ? "md:col-span-2" : "md:flex-col"}`}>
                    <LibraryBookCover
                      bookId={b.id}
                      title={b.title}
                      subjectLabel={subj === "other" ? "كتب تانية" : SUBJECT_LABELS[subj] || "كتب تانية"}
                      color={SUBJECT_COLORS[subj] || "#5C6370"}
                      single={single}
                    />
                    <div className="min-w-0 flex-1 flex flex-col gap-[6px]">
                      {editing?.id === b.id ? (
                        <div className="space-y-2">
                          <input
                            value={editing.title}
                            maxLength={120}
                            onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                            className="w-full min-h-[44px] rounded-xl border-2 border-[#E4D9C8] bg-[#FFFDF9] px-3 text-sm font-bold"
                          />
                          <div className="flex flex-wrap gap-2 items-center">
                            <select
                              value={editing.subject}
                              onChange={(e) => setEditing({ ...editing, subject: e.target.value })}
                              className="min-h-[44px] rounded-xl border-2 border-[#E4D9C8] bg-[#FFFDF9] px-2 text-sm font-bold"
                            >
                              {SUBJECT_ORDER.map((s) => (
                                <option key={s} value={s}>
                                  {s === "other" ? "مادة تانية" : SUBJECT_LABELS[s]}
                                </option>
                              ))}
                            </select>
                            <label className="flex items-center gap-1 text-xs font-bold text-[#5C6370]">
                              <span>صفحة 1 في الكتاب = صفحة الملف</span>
                              <input
                                type="number"
                                min={1}
                                value={editing.first}
                                onChange={(e) => setEditing({ ...editing, first: e.target.value })}
                                className="w-16 min-h-[44px] rounded-xl border-2 border-[#E4D9C8] bg-[#FFFDF9] px-2 text-sm font-bold text-center"
                              />
                            </label>
                          </div>
                          <div className="flex gap-2">
                            <button type="button" onClick={saveEdit} className="tactile-btn tactile-btn-teal min-h-[44px] px-4 rounded-xl text-sm font-bold cursor-pointer inline-flex items-center gap-2">
                              <Save className="w-4 h-4" aria-hidden="true" /> حفظ
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditing(null)}
                              aria-label="إلغاء"
                              className="tactile-btn tactile-btn-soft min-h-[42px] px-2 rounded-xl text-[13px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div>
                            <div className="font-extrabold text-[#1F242B] text-[15px] md:text-[14px] leading-[21px] md:leading-[20px] md:min-h-[40px] line-clamp-2 [overflow-wrap:anywhere]" title={b.title}>{b.title}</div>
                            <div className="text-[11px] sm:text-xs text-[#5C6370] mt-0.5 truncate">
                              {b.page_count} صفحة • {b.size_mb} ميجا • {TERM_BADGES[normalizeTerm(b.term)]}
                            </div>
                          </div>
                          <div className="rafiq-library-actions relative flex gap-[6px] mt-auto pt-[4px]" data-book-menu>
                            <a
                              href={`/api/books/${b.id}/file`}
                              target="_blank"
                              rel="noopener"
                              className="tactile-btn tactile-btn-primary min-h-[42px] px-2 rounded-xl text-[13px] font-bold inline-flex items-center justify-center gap-1 flex-1 min-w-0"
                            >
                              <ExternalLink className="w-4 h-4 shrink-0" />
                              <span>افتح</span>
                            </a>
                            <a
                              href={`/api/books/${b.id}/file?download=1`}
                              aria-label={`نزّل ${b.title}`}
                              title="نزّل"
                              className="tactile-btn tactile-btn-soft min-h-[42px] px-3 md:px-0 md:w-[42px] shrink-0 rounded-xl text-[13px] font-bold inline-flex items-center justify-center gap-1"
                            >
                              <Download className="w-4 h-4 shrink-0" />
                              <span className="md:hidden">نزّل</span>
                            </a>
                            <button
                              type="button"
                              aria-label={`المزيد عن ${b.title}`}
                              aria-haspopup="menu"
                              aria-expanded={menuId === b.id}
                              onClick={() => setMenuId(menuId === b.id ? null : b.id)}
                              className="tactile-btn tactile-btn-soft min-h-[42px] w-[42px] shrink-0 rounded-xl inline-flex items-center justify-center cursor-pointer"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>
                            {menuId === b.id && (
                              <div role="menu" className="absolute bottom-[calc(100%+6px)] inset-x-0 sm:inset-x-auto sm:end-0 sm:w-[190px] z-20 rounded-2xl border border-[#E4D9C8] bg-[#FFFDF9] p-1.5 shadow-lg">
                                <Link
                                  href={`/homework?book=${encodeURIComponent(b.id)}`}
                                  role="menuitem"
                                  onClick={() => setMenuId(null)}
                                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl px-2 text-[13px] font-extrabold whitespace-nowrap text-[#1F242B] hover:bg-[#FAF6EE]"
                                >
                                  <NotebookPen className="w-4 h-4 shrink-0" /> حل واجب منه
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
                                      className="flex w-full min-h-[42px] items-center gap-1.5 rounded-xl px-2 text-[13px] font-extrabold whitespace-nowrap text-[#1F242B] hover:bg-[#FAF6EE] cursor-pointer"
                                    >
                                      <Pencil className="w-4 h-4 shrink-0" /> تعديل
                                    </button>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setMenuId(null);
                                        remove(b);
                                      }}
                                      className="flex w-full min-h-[42px] items-center gap-1.5 rounded-xl px-2 text-[13px] font-extrabold whitespace-nowrap text-[#C93B3B] hover:bg-[#FAF6EE] cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4 shrink-0" /> حذف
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
                  );
                })}
              </div>
            </section>
          ))}
          </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
