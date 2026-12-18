"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, CalendarClock, Eye, EyeOff, RotateCcw } from "lucide-react";
import { TERM_LABELS, TERMS, type Term } from "@/lib/term-core";

interface TermChild {
  id: string;
  name: string;
  grade_level: string;
  currentTerm: 1 | 2;
  showFirstTerm: boolean;
}
interface TermSubject {
  id: string;
  name: string;
  grade_level: string;
  subject_type: string;
  term: Term;
  locked: boolean;
}
interface TermBook {
  id: string;
  title: string;
  subject_type: string;
  term: Term;
  locked: boolean;
}
interface TermsView {
  children: TermChild[];
  subjects: TermSubject[];
  books: TermBook[];
}

/**
 * «الترم والأرشفة» — parent-only card (phase 4).
 * Classify each subject book / library PDF into term one, term two or
 * general, then press «بدء الترم الثاني» per student or per grade.
 * Archiving hides first-term content from that student only; nothing is
 * deleted, points/history stay, and «إظهار الترم الأول» or cancelling
 * the switch brings everything back exactly as it was.
 */
export function TermsManagerCard({ onChanged }: { onChanged?: () => void }) {
  const [view, setView] = useState<TermsView | null>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    fetch("/api/parent/terms", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setView(j as TermsView))
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (body: Record<string, unknown>, key: string, doneMsg: string) => {
    if (busy) return;
    setBusy(key);
    setMsg("");
    try {
      const r = await fetch("/api/parent/terms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "معرفناش ننفذ، جرّب تاني");
      setView(j as TermsView);
      setMsg(doneMsg);
      onChanged?.();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "معرفناش ننفذ، جرّب تاني");
    } finally {
      setBusy("");
    }
  };

  const grades = useMemo(() => {
    const m = new Map<string, TermChild[]>();
    for (const c of view?.children || []) {
      m.set(c.grade_level, [...(m.get(c.grade_level) || []), c]);
    }
    return [...m.entries()];
  }, [view]);

  if (failed) return null;
  if (!view) {
    return <div className="h-36 rounded-3xl bg-[#F2EADB]/70 animate-pulse" aria-busy="true" />;
  }

  const termSelect = (
    value: Term,
    locked: boolean,
    label: string,
    onChange: (t: Term) => void
  ) => (
    <select
      aria-label={label}
      value={value}
      disabled={locked || busy !== ""}
      onChange={(e) => onChange(e.target.value as Term)}
      className="min-h-[44px] rounded-xl border border-[#E4D9C8] bg-[#FFFDF9] px-2 text-[13px] font-bold text-[#1F242B] shrink-0 disabled:opacity-60"
    >
      {TERMS.map((t) => (
        <option key={t} value={t}>
          {TERM_LABELS[t]}
        </option>
      ))}
    </select>
  );

  return (
    <section className="tactile-card rounded-3xl p-4 sm:p-6 space-y-5" data-testid="terms-manager">
      <div>
        <h3 className="font-extrabold text-base sm:text-lg text-[#1F242B] flex items-center gap-2">
          <Archive className="w-5 h-5 text-[#146B5E]" aria-hidden="true" />
          الترم والأرشفة
        </h3>
        <p className="text-[13px] text-[#5C6370] leading-relaxed mt-1">
          صنّف كل مادة وكتاب: ترم أول، ترم ثانٍ، أو عام (التأسيس والعام بيظهر طول السنة ومبيتأرشفش
          أبدًا). لما تدوس «بدء الترم الثاني» مواد الترم الأول بتختفي من عند الطالب في موادي والمكتبة
          والبحث ومهام اليوم والخطط وبنك الأخطاء واللعبة — من غير حذف، والنقط والسجل والتقدم زي ما
          هما. وتقدر ترجعها مؤقتًا للمراجعة أو تلغي التبديل خالص في أي وقت. مفيش تبديل تلقائي
          بتاريخ.
        </p>
        {msg && (
          <p className="text-xs sm:text-sm font-bold text-[#1F242B] bg-[#F2EADB] rounded-2xl px-3.5 py-2.5 mt-3" role="status">
            {msg}
          </p>
        )}
      </div>

      {/* Students: switch / re-show / revert */}
      <div className="space-y-3">
        <h4 className="font-extrabold text-sm text-[#1F242B]">الطلاب</h4>
        {view.children.map((c) => (
          <div
            key={c.id}
            className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E4D9C8] bg-[#FAF6EE] p-3"
          >
            <div className="min-w-0 flex-1">
              <div className="font-extrabold text-sm text-[#1F242B]">{c.name}</div>
              <div className="text-[11px] font-bold text-[#5C6370]">
                {c.grade_level} • {c.currentTerm === 2 ? "في الترم الثاني" : "في الترم الأول"}
                {c.currentTerm === 2 && c.showFirstTerm ? " • الترم الأول ظاهر مؤقتًا للمراجعة" : ""}
              </div>
            </div>
            {c.currentTerm === 1 ? (
              <button
                type="button"
                disabled={busy !== ""}
                data-testid={`start-second-term-${c.id}`}
                onClick={() => {
                  if (
                    window.confirm(
                      `بدء الترم الثاني لـ${c.name}؟ مواد وكتب الترم الأول هتختفي من عنده (من غير حذف)، والتأسيس والعام هيفضل ظاهر، والنقط والسجل مش هيتغيروا.`
                    )
                  ) {
                    void act(
                      { action: "start-second-term", childId: c.id },
                      `start-${c.id}`,
                      `بدأ الترم الثاني عند ${c.name} ✅ مواد الترم الأول اتأرشفت من عنده بس.`
                    );
                  }
                }}
                className="tactile-btn tactile-btn-teal min-h-[44px] px-4 rounded-2xl text-[13px] font-extrabold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <CalendarClock className="w-4 h-4" aria-hidden="true" />
                بدء الترم الثاني
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy !== ""}
                  data-testid={`show-first-term-${c.id}`}
                  onClick={() =>
                    void act(
                      { action: "show-first-term", childId: c.id, show: !c.showFirstTerm },
                      `show-${c.id}`,
                      c.showFirstTerm
                        ? `الترم الأول اتخفى تاني عند ${c.name}`
                        : `الترم الأول بقى ظاهر مؤقتًا عند ${c.name} للمراجعة`
                    )
                  }
                  className="tactile-btn tactile-btn-soft min-h-[44px] px-4 rounded-2xl text-[13px] font-extrabold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {c.showFirstTerm ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                  {c.showFirstTerm ? "إخفاء الترم الأول" : "إظهار الترم الأول"}
                </button>
                <button
                  type="button"
                  disabled={busy !== ""}
                  data-testid={`revert-term-${c.id}`}
                  onClick={() => {
                    if (window.confirm(`إلغاء التبديل ورجوع ${c.name} للترم الأول؟ كل حاجة هترجع زي ما كانت.`)) {
                      void act(
                        { action: "revert-term", childId: c.id },
                        `revert-${c.id}`,
                        `${c.name} رجع للترم الأول، وكل مواده ظاهرة زي ما كانت ✅`
                      );
                    }
                  }}
                  className="tactile-btn tactile-btn-soft min-h-[44px] px-4 rounded-2xl text-[13px] font-extrabold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  إلغاء التبديل
                </button>
              </>
            )}
          </div>
        ))}
        {grades
          .filter(([, kids]) => kids.length > 1 && kids.some((k) => k.currentTerm === 1))
          .map(([grade, kids]) => (
            <button
              key={grade}
              type="button"
              disabled={busy !== ""}
              data-testid={`start-second-term-grade-${grade}`}
              onClick={() => {
                if (
                  window.confirm(
                    `بدء الترم الثاني لكل طلاب ${grade} (${kids.map((k) => k.name).join("، ")})؟ مواد الترم الأول هتتأرشف من عندهم من غير حذف.`
                  )
                ) {
                  void act(
                    { action: "start-second-term", gradeLevel: grade },
                    `start-grade-${grade}`,
                    `بدأ الترم الثاني لطلاب ${grade} ✅`
                  );
                }
              }}
              className="tactile-btn tactile-btn-soft min-h-[44px] px-4 rounded-2xl text-[13px] font-extrabold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <CalendarClock className="w-4 h-4" aria-hidden="true" />
              بدء الترم الثاني لصف {grade} كله
            </button>
          ))}
      </div>

      {/* Subjects classification */}
      <div className="space-y-2">
        <h4 className="font-extrabold text-sm text-[#1F242B]">تصنيف المواد</h4>
        {view.subjects.length === 0 && (
          <p className="text-[13px] text-[#5C6370]">لسه مفيش مواد.</p>
        )}
        {view.subjects.map((s) => (
          <div
            key={s.id}
            className="flex items-center gap-2 rounded-2xl border border-[#E4D9C8] bg-[#FFFDF9] px-3 py-2"
          >
            <div className="min-w-0 flex-1">
              <div className="font-bold text-sm text-[#1F242B] [overflow-wrap:anywhere]">{s.name}</div>
              <div className="text-[11px] font-bold text-[#5C6370]">
                {s.locked ? "تأسيس — عام دايمًا ومبيتأرشفش" : s.grade_level || "مادة"}
              </div>
            </div>
            {termSelect(s.term, s.locked, `ترم مادة ${s.name}`, (t) =>
              void act(
                { action: "set-folder-term", folderId: s.id, term: t },
                `folder-${s.id}`,
                `«${s.name}» بقت ${TERM_LABELS[t]}`
              )
            )}
          </div>
        ))}
      </div>

      {/* Library books classification */}
      <div className="space-y-2">
        <h4 className="font-extrabold text-sm text-[#1F242B]">تصنيف كتب المكتبة (PDF)</h4>
        {view.books.length === 0 && (
          <p className="text-[13px] text-[#5C6370]">لسه مفيش كتب PDF في مكتبة صفوف أولادك.</p>
        )}
        {view.books.map((b) => (
          <div
            key={b.id}
            className="flex items-center gap-2 rounded-2xl border border-[#E4D9C8] bg-[#FFFDF9] px-3 py-2"
          >
            <div className="min-w-0 flex-1 font-bold text-sm text-[#1F242B] [overflow-wrap:anywhere]">
              {b.title}
            </div>
            {termSelect(b.term, b.locked, `ترم كتاب ${b.title}`, (t) =>
              void act(
                { action: "set-book-term", bookId: b.id, term: t },
                `book-${b.id}`,
                `«${b.title}» بقى ${TERM_LABELS[t]}`
              )
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
