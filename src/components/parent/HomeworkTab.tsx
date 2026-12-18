"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BookOpen, ChevronDown, Download, FileDown, FileUp, Loader2, NotebookPen, Trash2 } from "lucide-react";
import { MAX_BOOK_MB, uploadBookPdf } from "@/lib/book-upload-client";
import { useApp } from "../AppProvider";
import { RetryCard } from "../RetryCard";
import {
  formatRiyadhDate,
  isLatin,
  MODE_LABELS,
  SUBJECT_LABELS,
  type HwBook,
  type HwListItem,
  type HwSession,
} from "@/lib/homework-client";

const VERDICT: Record<string, string> = { correct: "✅ صح", partial: "🟡 قرب", wrong: "🔁 غلط" };

function Txt({ text }: { text: string }) {
  const ltr = isLatin(text);
  return (
    <span dir={ltr ? "ltr" : "rtl"} className={`whitespace-pre-wrap ${ltr ? "font-english" : ""}`}>
      {text}
    </span>
  );
}

function BooksManager({ childId, childName }: { childId: string; childName: string }) {
  const [books, setBooks] = useState<HwBook[] | null>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const [offsets, setOffsets] = useState<Record<string, string>>({});
  const fileRef = React.useRef<HTMLInputElement>(null);
  const q = childId ? `?childId=${encodeURIComponent(childId)}` : "";

  const load = useCallback(() => {
    fetch(`/api/books${q}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setBooks(j.books || []))
      .catch(() => setBooks([]));
  }, [q]);

  useEffect(() => {
    load();
  }, [load]);

  const upload = async (f: File) => {
    setMsg("");
    if (f.size > MAX_BOOK_MB * 1024 * 1024) return setMsg(`الكتاب أكبر من ${MAX_BOOK_MB} ميجابايت`);
    setPct(0);
    const r = await uploadBookPdf(f, { title: f.name.replace(/\.pdf$/i, "") || "كتاب", childId }, setPct);
    setPct(null);
    if (!r.ok) setMsg(r.error || "معرفناش نرفع الكتاب");
    load();
  };

  const saveOffset = async (b: HwBook) => {
    const firstFilePage = Math.round(Number(offsets[b.id]));
    if (!Number.isFinite(firstFilePage) || firstFilePage < 1) return;
    await fetch(`/api/books/${b.id}${q}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ page_offset: firstFilePage - 1 }),
    });
    load();
  };

  const remove = async (b: HwBook) => {
    if (!window.confirm(`تحذف كتاب «${b.title}»؟ (الواجبات اللي اتعملت منه هتفضل)`)) return;
    await fetch(`/api/books/${b.id}${q}`, { method: "DELETE" });
    load();
  };

  return (
    <div className="tactile-card rounded-3xl p-4 sm:p-5 space-y-3">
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-extrabold text-[#1F242B] flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-[#C44A20]" /> كتب الواجب ({childName})
          </div>
          <p className="text-xs text-[#5C6370]">دي نفس كتب «المكتبة» لصف الطفل: ارفع كتاب المدرسة PDF مرة واحدة، وكل طلاب الصف يختاروا صفحة الواجب منه من «حل الواجب ← من الكتاب».</p>
        </div>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={pct !== null}
          className="tactile-btn tactile-btn-primary min-h-[44px] px-4 rounded-xl text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
        >
          {pct !== null ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
          <span>{pct !== null ? `بيرفع ${pct}%` : "ضيف كتاب PDF"}</span>
        </button>
      </div>
      {msg && <div role="alert" className="text-sm font-bold text-[#A12F2F]">{msg}</div>}
      {books === null ? (
        <div className="h-12 rounded-2xl bg-[#F2EADB] animate-pulse" />
      ) : books.length === 0 ? (
        <div className="text-sm text-[#5C6370]">لسه مفيش كتب.</div>
      ) : (
        <ul className="divide-y divide-[#E4D9C8]">
          {books.map((b) => (
            <li key={b.id} className="py-2.5 flex flex-wrap items-center gap-3">
              <img src={`/api/books/${b.id}/page/1?size=thumb${q.replace("?", "&")}`} alt="" loading="lazy" className="w-10 h-14 object-cover rounded-md border border-[#E4D9C8] bg-[#F2EADB]" />
              <div className="min-w-0 flex-1">
                <div className="font-bold text-[#1F242B] truncate">{b.title}</div>
                <div className="text-xs text-[#5C6370]">{b.page_count} صفحة • {b.size_mb} ميجا</div>
              </div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#5C6370]">
                <span>صفحة 1 في الكتاب = صفحة الملف</span>
                <input
                  type="number"
                  min={1}
                  max={b.page_count}
                  value={offsets[b.id] ?? String(b.page_offset + 1)}
                  onChange={(e) => setOffsets((o) => ({ ...o, [b.id]: e.target.value }))}
                  onBlur={() => saveOffset(b)}
                  className="w-16 min-h-[44px] rounded-lg border-2 border-[#E4D9C8] bg-[#FFFDF9] px-2 text-sm text-[#1F242B]"
                />
              </label>
              <button
                type="button"
                onClick={() => remove(b)}
                aria-label="حذف الكتاب"
                className="w-11 h-11 rounded-xl flex items-center justify-center text-[#C93B3B] hover:bg-[#C93B3B]/10 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function HomeworkTab() {
  const { activeChild } = useApp();
  // List/failure are tagged with the child query: switching children
  // derives back to "loading / not failed" during render, and the open
  // item closes via the prev-prop pattern below.
  const [listState, setListState] = useState<{ query: string; list: HwListItem[] | null } | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const [open, setOpen] = useState<string>("");
  const [detail, setDetail] = useState<HwSession | null>(null);
  const [deleting, setDeleting] = useState("");

  const query = activeChild?.id ? `?childId=${encodeURIComponent(activeChild.id)}` : "";
  const list = listState && listState.query === query ? listState.list : null;
  const failed = failedFor === query;
  const setList = (updater: (l: HwListItem[] | null) => HwListItem[] | null) =>
    setListState((prev) => ({
      query,
      list: updater(prev && prev.query === query ? prev.list : null),
    }));

  const [prevQuery, setPrevQuery] = useState(query);
  if (prevQuery !== query) {
    setPrevQuery(query);
    setOpen("");
  }

  const fetchSessions = useCallback(async (): Promise<HwListItem[]> => {
    const r = await fetch(`/api/homework${query}`, { cache: "no-store" });
    if (!r.ok) throw new Error("homework");
    const j = await r.json();
    return (j.sessions || []) as HwListItem[];
  }, [query]);

  const load = useCallback(() => {
    setFailedFor(null);
    setListState({ query, list: null });
    fetchSessions()
      .then((sessions) => setListState({ query, list: sessions }))
      .catch(() => setFailedFor(query));
  }, [fetchSessions, query]);

  useEffect(() => {
    let alive = true;
    fetchSessions()
      .then((sessions) => {
        if (alive) setListState({ query, list: sessions });
      })
      .catch(() => {
        if (alive) setFailedFor(query);
      });
    return () => {
      alive = false;
    };
  }, [fetchSessions, query]);

  const toggle = async (id: string) => {
    if (open === id) {
      setOpen("");
      return;
    }
    setOpen(id);
    setDetail(null);
    const sep = query ? "&" : "?";
    const r = await fetch(`/api/homework/${id}${query}${sep}full=1`, { cache: "no-store" }).catch(() => null);
    if (r?.ok) setDetail((await r.json()).session);
  };

  const remove = async (id: string) => {
    if (!window.confirm("تحذف الواجب ده وصوره؟")) return;
    setDeleting(id);
    const r = await fetch(`/api/homework/${id}${query}`, { method: "DELETE" }).catch(() => null);
    setDeleting("");
    if (r?.ok) {
      setList((l) => (l || []).filter((s) => s.id !== id));
      if (open === id) setOpen("");
    }
  };

  if (failed) return <RetryCard title="الواجبات" onRetry={load} />;
  if (!list) return <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;

  const done = list.filter((s) => s.status === "done" && s.score !== null);
  const avg = done.length ? Math.round(done.reduce((a, s) => a + (s.score || 0), 0) / done.length) : null;
  const hints = list.reduce((a, s) => a + s.hints_used, 0);

  return (
    <div className="space-y-4">
      {activeChild && <BooksManager childId={activeChild.id} childName={activeChild.name} />}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "واجبات", value: list.length },
          { label: "متوسط الدرجة", value: avg === null ? "—" : `${avg}%` },
          { label: "تلميحات", value: hints },
        ].map((c) => (
          <div key={c.label} className="tactile-card rounded-2xl p-4 text-center">
            <div className="text-2xl font-extrabold text-[#1F242B]">{c.value}</div>
            <div className="text-xs font-bold text-[#5C6370]">{c.label}</div>
          </div>
        ))}
      </div>

      {list.length === 0 ? (
        <div className="tactile-card rounded-3xl p-8 text-center space-y-2">
          <NotebookPen className="w-10 h-10 text-[#C44A20] mx-auto" />
          <div className="font-extrabold text-[#1F242B]">لسه {activeChild?.name || "الطفل"} ما رفعش واجبات</div>
          <p className="text-sm text-[#5C6370]">من صفحة الطفل: «حل الواجب» ← صوّر الصفحة.</p>
        </div>
      ) : (
        <div className="tactile-card rounded-3xl overflow-hidden">
          <div className="hidden md:grid grid-cols-[1.4fr_2fr_1fr_0.8fr_0.8fr_0.8fr_auto] gap-3 px-5 py-3 bg-[#F2EADB] text-xs font-extrabold text-[#5C6370]">
            <span>التاريخ</span>
            <span>الواجب</span>
            <span>الطريقة</span>
            <span>تلميحات</span>
            <span>حلول اتشافت</span>
            <span>الدرجة</span>
            <span className="w-11" />
          </div>
          <ul className="divide-y divide-[#E4D9C8]">
            {list.map((s) => (
              <li key={s.id}>
                <div className="flex md:grid md:grid-cols-[1.4fr_2fr_1fr_0.8fr_0.8fr_0.8fr_auto] gap-3 items-center px-4 md:px-5 py-3">
                  <span className="hidden md:block text-sm text-[#5C6370]">{formatRiyadhDate(s.created_at)}</span>
                  <button
                    type="button"
                    onClick={() => toggle(s.id)}
                    aria-expanded={open === s.id}
                    className="flex-1 min-w-0 min-h-[44px] text-right cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 font-bold text-[#1F242B]">
                      <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${open === s.id ? "rotate-180" : ""}`} />
                      <span className="truncate">{s.title || "واجب"}</span>
                    </span>
                    <span className="block text-[11px] font-bold text-[#5C6370] pr-5">
                      {SUBJECT_LABELS[s.subject] || "واجب"} • {s.questions_count} سؤال{s.annotated ? " • ✍️ كتب على الصفحة" : ""}
                      <span className="md:hidden">
                        {" "}• {formatRiyadhDate(s.created_at)} • {s.mode ? MODE_LABELS[s.mode] : "لسه ما بدأش"} • تلميحات {s.hints_used} • حلول {s.solutions_shown}
                      </span>
                    </span>
                  </button>
                  <span className="hidden md:block text-sm">
                    {s.mode ? MODE_LABELS[s.mode] : s.status === "new" ? "لسه ما اتقراش" : "لسه ما اختارش"}
                  </span>
                  <span className="hidden md:block text-sm">{s.hints_used}</span>
                  <span className="hidden md:block text-sm">{s.solutions_shown}</span>
                  <span className="shrink-0">
                    {s.status === "done" && s.score !== null ? (
                      <span className="px-2.5 py-1 rounded-lg bg-[#146B5E]/10 text-[#146B5E] text-sm font-extrabold whitespace-nowrap">
                        {s.score}% <span className="text-xs">({s.correct}/{s.total})</span>
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg bg-[#F2EADB] text-[#5C6370] text-xs font-bold whitespace-nowrap">لسه ما خلصش</span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => remove(s.id)}
                    disabled={deleting === s.id}
                    aria-label="حذف الواجب"
                    className="shrink-0 w-11 h-11 rounded-xl flex items-center justify-center text-[#C93B3B] hover:bg-[#C93B3B]/10 cursor-pointer"
                  >
                    {deleting === s.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  </button>
                </div>

                {open === s.id && (
                  <div className="px-4 md:px-5 pb-5 bg-[#FAF6EE]">
                    {!detail ? (
                      <div className="h-24 rounded-2xl bg-[#F2EADB] animate-pulse" />
                    ) : (
                      <div className="space-y-3 pt-3">
                        <div className="flex gap-3 overflow-x-auto pb-1">
                          {detail.images.map((img) => {
                            const qs = query.replace("?", "&");
                            const src =
                              img.kind === "page"
                                ? `/api/homework/${detail.id}/export?format=png&i=${img.index}&inline=1${qs}`
                                : `/api/homework/${detail.id}/image?i=${img.index}${qs}`;
                            return (
                              <div key={img.index} className="shrink-0 w-36 sm:w-44 space-y-1">
                                <a href={src} target="_blank" rel="noreferrer" className="block rounded-xl overflow-hidden border border-[#E4D9C8] bg-white">
                                  <img src={src} alt={img.kind === "page" ? "صفحة الواجب بكتابة الطفل" : "ورقة الإجابات"} loading="lazy" className="w-full aspect-[3/4] object-cover object-top" />
                                </a>
                                {img.kind === "page" && (
                                  <a
                                    href={`/api/homework/${detail.id}/export?format=png&i=${img.index}${qs}`}
                                    className="flex items-center justify-center gap-1 min-h-[44px] rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold text-[#1F242B]"
                                  >
                                    <Download className="w-3.5 h-3.5" /> صورة
                                  </a>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        <a
                          href={`/api/homework/${detail.id}/export?format=pdf${query.replace("?", "&")}`}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#1F242B] text-[#FFFDF9] text-sm font-bold"
                        >
                          <FileDown className="w-4 h-4" /> تحميل الواجب PDF
                        </a>
                        {detail.result?.summary && <p className="text-sm text-[#1F242B] font-bold">{detail.result.summary}</p>}
                        <ol className="space-y-2">
                          {detail.questions.map((q) => {
                            const item = detail.result?.items.find((it) => it.index === q.index);
                            const ans = detail.answers[String(q.index)];
                            return (
                              <li key={q.index} className="rounded-2xl bg-[#FFFDF9] border border-[#E4D9C8] p-3 text-sm space-y-1">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="font-bold text-[#1F242B]">
                                    {q.index + 1}. <Txt text={q.text} />
                                  </div>
                                  {item && <span className="shrink-0 text-xs font-extrabold">{VERDICT[item.verdict]}</span>}
                                </div>
                                {ans && (
                                  <div className="text-[#2457A7]">
                                    إجابته: <Txt text={ans} />
                                  </div>
                                )}
                                {q.solution && (
                                  <div className="text-[#146B5E]">
                                    الإجابة الصح: <Txt text={q.solution.final_answer} />
                                  </div>
                                )}
                                <div className="text-xs text-[#5C6370] flex flex-wrap gap-x-3">
                                  {q.thread.length > 0 && <span>رسائل مع رفيق: {q.thread.length}</span>}
                                  {q.revealed && <span>شاف الحل</span>}
                                  {q.solved && <span>حلّه مع رفيق</span>}
                                  {item?.feedback && <span>ملاحظة رفيق: {item.feedback}</span>}
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
