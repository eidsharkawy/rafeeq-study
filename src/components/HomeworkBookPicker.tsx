"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { BookOpen, Check, ChevronLeft, ChevronRight, FileUp, Loader2, Sparkles } from "lucide-react";
import { MAX_BOOK_MB, uploadBookPdf } from "@/lib/book-upload-client";
import { SUBJECT_LABELS, type HwBook } from "@/lib/homework-client";

const WINDOW = 8;
const MAX_PAGES = 4;

/** "من الكتاب": pick a saved textbook PDF and up to 4 of its pages (with thumbnails). */
export function HomeworkBookPicker({
  busy,
  onStart,
  initialBookId = "",
}: {
  busy: boolean;
  onStart: (bookId: string, pdfPages: number[]) => void;
  initialBookId?: string;
}) {
  const [books, setBooks] = useState<HwBook[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [bookId, setBookId] = useState("");
  const [start, setStart] = useState(1);
  const [jump, setJump] = useState("");
  const [jumpTo, setJumpTo] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const applyBooks = useCallback(
    (list: HwBook[]) => {
      setBooks(list);
      setBookId((cur) =>
        cur && list.some((b) => b.id === cur) ? cur : list.some((b) => b.id === initialBookId) ? initialBookId : list[0]?.id || ""
      );
    },
    [initialBookId]
  );

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const r = await fetch("/api/books", { cache: "no-store" });
      if (!r.ok) throw new Error();
      applyBooks(((await r.json()).books || []) as HwBook[]);
    } catch {
      setFailed(true);
    }
  }, [applyBooks]);

  useEffect(() => {
    let alive = true;
    fetch("/api/books", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("books"))))
      .then((j) => {
        if (alive) applyBooks((j.books || []) as HwBook[]);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [applyBooks]);

  const book = books?.find((b) => b.id === bookId) || null;
  const printed = (pdfPage: number) => pdfPage - (book?.page_offset || 0);

  // Switching books resets the page selection: re-derive during render
  // (prev-prop pattern) instead of resetting inside an effect.
  const bookKey = `${bookId}|${book?.page_offset || 0}|${book?.page_count || 0}`;
  const [prevBookKey, setPrevBookKey] = useState(bookKey);
  if (prevBookKey !== bookKey) {
    setPrevBookKey(bookKey);
    setPicked([]);
    setStart(Math.min(Math.max(1, 1 + (book?.page_offset || 0)), book?.page_count || 1));
  }

  const goTo = () => {
    if (!book) return;
    const n = Math.round(Number(jump));
    if (!Number.isFinite(n)) return;
    const first = Math.min(book.page_count, Math.max(1, n + book.page_offset));
    setStart(first);
    const toN = Math.round(Number(jumpTo));
    if (jumpTo.trim() && Number.isFinite(toN) && toN >= n) {
      const last = Math.min(book.page_count, Math.max(first, toN + book.page_offset));
      const range = Array.from({ length: last - first + 1 }, (_, i) => first + i);
      setPicked(range.slice(0, MAX_PAGES));
      setMsg(range.length > MAX_PAGES ? `اخترت أول ${MAX_PAGES} صفحات بس (أقصى حاجة للواجب الواحد)` : "");
      return;
    }
    setMsg("");
    setPicked((p) => (p.includes(first) || p.length >= MAX_PAGES ? p : [...p, first]));
  };

  const toggle = (n: number) => {
    setMsg("");
    setPicked((p) => {
      if (p.includes(n)) return p.filter((x) => x !== n);
      if (p.length >= MAX_PAGES) {
        setMsg(`أقصى حاجة ${MAX_PAGES} صفحات`);
        return p;
      }
      return [...p, n].sort((a, b) => a - b);
    });
  };

  const upload = async (file: File) => {
    setMsg("");
    if (file.type && file.type !== "application/pdf") return setMsg("اختار ملف PDF");
    if (file.size > MAX_BOOK_MB * 1024 * 1024) return setMsg(`الكتاب أكبر من ${MAX_BOOK_MB} ميجابايت`);
    setUploadPct(0);
    const res = await uploadBookPdf(file, { title: file.name.replace(/\.pdf$/i, "").slice(0, 120) || "كتاب" }, setUploadPct);
    setUploadPct(null);
    if (!res.ok) return setMsg(res.error || "معرفناش نرفع الكتاب");
    await load();
  };

  const subjectGroups = useMemo(() => {
    const m = new Map<string, HwBook[]>();
    for (const b of books || []) m.set(b.subject_type || "other", [...(m.get(b.subject_type || "other") || []), b]);
    return [...m.entries()];
  }, [books]);

  const pagesInWindow = book
    ? Array.from({ length: Math.min(WINDOW, book.page_count - start + 1) }, (_, i) => start + i)
    : [];

  return (
    <div className="mt-5 rounded-2xl border-2 border-[#E4D9C8] bg-[#FAF6EE] p-3 sm:p-4 space-y-4">
      <input
        ref={fileRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) upload(f);
          e.target.value = "";
        }}
      />

      {failed ? (
        <button type="button" onClick={load} className="tactile-btn tactile-btn-soft min-h-[44px] px-4 rounded-xl text-sm font-bold cursor-pointer">
          حاول تاني
        </button>
      ) : books === null ? (
        <div className="h-16 rounded-2xl bg-[#F2EADB] animate-pulse" />
      ) : (
        <div className="space-y-3">
          {subjectGroups.map(([subj, list]) => (
            <div key={subj}>
              <div className="text-xs font-extrabold text-[#5C6370] mb-1.5">{SUBJECT_LABELS[subj] || "كتب تانية"}</div>
              <div className="flex flex-wrap gap-2">
                {list.map((b) => (
                <button
                    key={b.id}
                    type="button"
                    onClick={() => setBookId(b.id)}
                    aria-pressed={b.id === bookId}
                    className={`shrink-0 min-h-[52px] max-w-[220px] px-3 rounded-2xl border-2 text-right cursor-pointer ${
                      b.id === bookId ? "bg-[#1F242B] text-[#FFFDF9] border-[#1F242B]" : "bg-[#FFFDF9] text-[#1F242B] border-[#E4D9C8]"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-sm font-extrabold">
                      <BookOpen className="w-4 h-4 shrink-0" />
                      <span className="truncate">{b.title}</span>
                    </div>
                    <div className={`text-[11px] ${b.id === bookId ? "text-[#E4D9C8]" : "text-[#5C6370]"}`}>{b.page_count} صفحة</div>
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={uploadPct !== null}
            className="shrink-0 min-h-[52px] px-3 rounded-2xl border-2 border-dashed border-[#C44A20] text-[#C44A20] text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {uploadPct !== null ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
            <span>{uploadPct !== null ? `بيرفع ${uploadPct}%` : "ضيف كتاب PDF"}</span>
          </button>
          <Link href="/library" className="shrink-0 min-h-[52px] px-3 rounded-2xl border-2 border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B] text-sm font-bold inline-flex items-center gap-1.5">
            <BookOpen className="w-4 h-4" />
            <span>فتح المكتبة</span>
          </Link>
          </div>
        </div>
      )}

      {books && books.length === 0 && uploadPct === null && (
        <p className="text-sm text-[#5C6370]">لسه مفيش كتب في مكتبة الصف. ضيف كتاب المدرسة PDF مرة واحدة، وبعد كده اختار صفحة الواجب منه على طول.</p>
      )}

      {book && (
        <>
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-xs font-bold text-[#5C6370]">
              <span>من صفحة</span>
              <input
                type="number"
                inputMode="numeric"
                min={1 - book.page_offset}
                max={book.page_count - book.page_offset}
                value={jump}
                onChange={(e) => setJump(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && goTo()}
                className="w-28 min-h-[48px] rounded-xl border-2 border-[#E4D9C8] bg-[#FFFDF9] px-3 text-base font-bold text-[#1F242B] focus:outline-none focus:border-[#C44A20]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold text-[#5C6370]">
              <span>إلى صفحة (اختياري)</span>
              <input
                type="number"
                inputMode="numeric"
                min={1 - book.page_offset}
                max={book.page_count - book.page_offset}
                value={jumpTo}
                onChange={(e) => setJumpTo(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && goTo()}
                className="w-28 min-h-[48px] rounded-xl border-2 border-[#E4D9C8] bg-[#FFFDF9] px-3 text-base font-bold text-[#1F242B] focus:outline-none focus:border-[#C44A20]"
              />
            </label>
            <button type="button" onClick={goTo} className="tactile-btn tactile-btn-soft min-h-[48px] px-4 rounded-xl text-sm font-bold cursor-pointer">
              اختار الصفحات
            </button>
            <div className="flex gap-1 mr-auto">
              <button
                type="button"
                aria-label="الصفحات اللي قبل"
                onClick={() => setStart((s) => Math.max(1, s - WINDOW))}
                disabled={start <= 1}
                className="w-11 h-11 rounded-xl border-2 border-[#E4D9C8] bg-[#FFFDF9] flex items-center justify-center disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="الصفحات اللي بعد"
                onClick={() => setStart((s) => Math.min(book.page_count, s + WINDOW))}
                disabled={start + WINDOW > book.page_count}
                className="w-11 h-11 rounded-xl border-2 border-[#E4D9C8] bg-[#FFFDF9] flex items-center justify-center disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            {pagesInWindow.map((n) => {
              const on = picked.includes(n);
              return (
                <button
                  key={`${book.id}-${n}`}
                  type="button"
                  onClick={() => toggle(n)}
                  aria-pressed={on}
                  aria-label={`صفحة ${printed(n)}`}
                  className={`relative rounded-xl overflow-hidden border-[3px] bg-[#FFFDF9] cursor-pointer ${
                    on ? "border-[#146B5E]" : "border-[#E4D9C8]"
                  }`}
                >
                  <img
                    src={`/api/books/${book.id}/page/${n}?size=thumb`}
                    alt=""
                    loading="lazy"
                    className="w-full aspect-[3/4] object-cover object-top bg-[#F2EADB]"
                  />
                  <span
                    className={`absolute bottom-0 inset-x-0 py-1 text-[11px] font-extrabold ${
                      on ? "bg-[#146B5E] text-[#FFFDF9]" : "bg-[#1F242B]/70 text-[#FFFDF9]"
                    }`}
                  >
                    ص {printed(n)}
                  </span>
                  {on && (
                    <span className="absolute top-1 left-1 w-7 h-7 rounded-full bg-[#146B5E] text-[#FFFDF9] flex items-center justify-center">
                      <Check className="w-4 h-4" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-bold text-[#5C6370]">
              {picked.length ? `اخترت: ${picked.map(printed).join("، ")}` : "اضغط على صفحة الواجب (لحد 4 صفحات)"}
            </div>
            <button
              type="button"
              onClick={() => onStart(book.id, picked)}
              disabled={busy || picked.length === 0}
              className="tactile-btn tactile-btn-teal min-h-[56px] px-6 rounded-2xl text-base font-extrabold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Sparkles className="w-5 h-5" />}
              <span>{busy ? "رفيق بيقرا الواجب..." : "يلا نبدأ"}</span>
            </button>
          </div>
        </>
      )}

      {msg && (
        <div role="alert" className="rounded-xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 px-3 py-2 text-sm font-bold text-[#A12F2F]">
          {msg}
        </div>
      )}
    </div>
  );
}
