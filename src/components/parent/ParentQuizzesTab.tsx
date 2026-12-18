"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { DateField } from "@/components/DateField";
import { Camera, CheckCircle2, CheckSquare, ChevronDown, ChevronUp, ClipboardList, Clock, Eye, EyeOff, Plus, Printer, Send, Square, Trash2, XCircle, BookOpen, CalendarClock, HelpCircle, PenLine } from "lucide-react";
import { formatClock } from "@/lib/learn-shared";
import { useApp } from "../AppProvider";
import { HomeworkPhotoQuestions } from "./HomeworkPhotoQuestions";

interface ChildOpt {
  id: string;
  name: string;
  avatar: string;
  grade_level: string;
  library_id: string;
}
interface ChildResult {
  assignment_id: string;
  child_id: string;
  name: string;
  avatar: string;
  status: string;
  score: number;
  total: number;
  pct: number;
  late: boolean;
  timed_out: boolean;
  duration_sec: number;
  finished_at: string | null;
  attempts_count?: number;
  best_score?: number;
  best_pct?: number;
}
interface ChildAttemptInfo {
  attempt_no: number;
  score: number;
  total: number;
  pct: number;
  duration_sec: number;
  finished_at: string;
}
interface QuizListItem {
  id: string;
  title: string;
  subject_name: string;
  total: number;
  custom_count: number;
  time_limit_sec: number | null;
  due_at: string | null;
  created_at: string;
  children: ChildResult[];
}
interface QuizDetail {
  id: string;
  title: string;
  total: number;
  children: Array<
    ChildResult & {
      overdue: boolean;
      xp: number;
      started_at: string | null;
      attempts?: ChildAttemptInfo[];
      wrong: Array<{ id: string; prompt: string; unit_name: string; given: string; correct_answer: string; explanation_ar: string }>;
    }
  >;
}
interface SubjectOpt {
  id: string;
  name: string;
  questions: number;
  units: Array<{ id: string; name: string; questions: number }>;
}
interface CustomQ {
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
}

const inputCls = "w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold text-[#1F242B] outline-none focus:border-[#2457A7]";
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("ar-EG", { day: "numeric", month: "short", timeZone: "Asia/Riyadh" });
const tone = (p: number) => (p >= 85 ? "#146B5E" : p >= 60 ? "#9A6B16" : "#C93B3B");

function StatusChip({ c }: { c: ChildResult }) {
  if (c.status === "done")
    return (
      <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold" style={{ background: `${tone(c.pct)}1f`, color: tone(c.pct) }}>
        {c.pct}٪ ({c.score}/{c.total}){c.late ? " • متأخر" : ""}
      </span>
    );
  return (
    <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-[#2457A7]/10 text-[#2457A7]">
      {c.status === "started" ? "بدأ ولم يُسلّم" : "لم يبدأ"}
    </span>
  );
}

function emptyQ(): CustomQ {
  return { prompt: "", options: ["", "", "", ""], correct: 0, explanation: "" };
}

function autoTitle(subject: SubjectOpt | null, unitIds: string[]): string {
  if (!subject) return "";
  const chosen = unitIds.length ? subject.units.filter((u) => unitIds.includes(u.id)) : [];
  let text = `اختبار ${subject.name}`;
  if (chosen.length === 1) {
    text = `اختبار ${subject.name} - ${chosen[0].name}`;
  } else if (chosen.length === 2) {
    text = `اختبار ${subject.name} - ${chosen[0].name} و${chosen[1].name}`;
  } else if (chosen.length === 3) {
    text = `اختبار ${subject.name} - ${chosen[0].name} ودرسين آخرين`;
  } else if (chosen.length >= 4) {
    text = `اختبار ${subject.name} - ${chosen[0].name} و${chosen.length - 1} دروس أخرى`;
  }
  return text.slice(0, 120);
}

function CreateForm({ kids, defaultChildId, onCreated, onCancel }: { kids: ChildOpt[]; defaultChildId: string; onCreated: (msg: string) => void; onCancel: () => void }) {
  const [title, setTitle] = useState("");
  const titleTouchedRef = useRef(false);
  const [childIds, setChildIds] = useState<string[]>(defaultChildId ? [defaultChildId] : []);
  // Subjects are tagged with the library they were fetched for: another
  // library derives back to "not loaded" during render.
  const [subjectsState, setSubjectsState] = useState<{ key: string; list: SubjectOpt[] } | null>(null);
  const [subjectId, setSubjectId] = useState("");
  const [unitIds, setUnitIds] = useState<string[]>([]);
  const [bankCount, setBankCount] = useState(10);
  const [custom, setCustom] = useState<CustomQ[]>([]);
  const [dueDate, setDueDate] = useState("");
  const [timeLimit, setTimeLimit] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const lib = useMemo(() => kids.find((c) => c.id === childIds[0])?.library_id || "", [kids, childIds]);
  const firstChild = childIds[0] || "";

  const subjects =
    firstChild && subjectsState && subjectsState.key === lib ? subjectsState.list : null;

  useEffect(() => {
    if (!firstChild) return;
    let alive = true;
    fetch(`/api/parent-quizzes/options?childId=${encodeURIComponent(firstChild)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { subjects: [] }))
      .then((j) => {
        if (!alive) return;
        const list = (j.subjects || []) as SubjectOpt[];
        setSubjectsState({ key: lib, list });
        setSubjectId((cur) => (list.some((s) => s.id === cur) ? cur : list.find((s) => s.questions > 0)?.id || list[0]?.id || ""));
        setUnitIds([]);
      })
      .catch(() => {
        if (alive) setSubjectsState({ key: lib, list: [] });
      });
    return () => {
      alive = false;
    };
    // the lesson list depends on the library, not on which sibling of the same grade is first
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib]);

  const subject = useMemo(
    () => subjects?.find((s) => s.id === subjectId) || null,
    [subjects, subjectId]
  );

  useEffect(() => {
    if (!titleTouchedRef.current) {
      setTitle(autoTitle(subject, unitIds));
    }
  }, [subject, unitIds]);
  const available = subject ? (unitIds.length ? subject.units.filter((u) => unitIds.includes(u.id)).reduce((s, u) => s + u.questions, 0) : subject.questions) : 0;
  const drawn = Math.min(bankCount, available);
  const validCustom = custom.filter((q) => q.prompt.trim().length >= 3 && q.options.filter((o) => o.trim()).length >= 2 && q.options[q.correct]?.trim());
  const totalQ = drawn + validCustom.length;

  const toggleChild = (id: string) =>
    setChildIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const toggleUnit = (id: string) => setUnitIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const updQ = (i: number, patch: Partial<CustomQ>) => setCustom((l) => l.map((q, idx) => (idx === i ? { ...q, ...patch } : q)));
  const updOpt = (i: number, j: number, v: string) =>
    setCustom((l) => l.map((q, idx) => (idx === i ? { ...q, options: q.options.map((o, k) => (k === j ? v : o)) } : q)));

  const submit = async () => {
    setError("");
    const finalTitle = title.trim() || autoTitle(subject, unitIds);
    if (!finalTitle) return setError("اكتب عنوان للاختبار");
    if (!childIds.length) return setError("اختر طفل واحد على الأقل");
    if (!subject) return setError("اختر المادة");
    if (custom.length !== validCustom.length) return setError("أكمل الأسئلة المكتوبة (نص السؤال واختياران على الأقل وحدد الإجابة الصحيحة) أو احذف الناقص");
    if (totalQ < 1) return setError("ضيف أسئلة من البنك أو اكتب سؤال بنفسك");
    setBusy(true);
    const res = await fetch("/api/parent-quizzes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: finalTitle,
        child_ids: childIds,
        subject_id: subject.id,
        unit_ids: unitIds,
        bank_count: drawn,
        custom: validCustom.map((q) => ({
          prompt: q.prompt,
          options: q.options,
          correct: q.correct,
          explanation: q.explanation,
        })),
        due_date: dueDate || null,
        time_limit_min: timeLimit ? Number(timeLimit) : null,
      }),
    }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res || !res.ok) return setError(j.error || "تعذر إنشاء الاختبار، حاول مرة أخرى");
    titleTouchedRef.current = false;
    setTitle("");
    onCreated(
      `تم إرسال الاختبار إلى ${j.assigned} ${j.assigned === 1 ? "طفل" : "أطفال"}` +
        (j.bankShort > 0 ? `. المتاح من البنك أقل من المطلوب بـ ${j.bankShort} سؤال` : "")
    );
  };

  return (
    <div className="space-y-5" data-testid="quiz-create">
      <section className="tactile-card rounded-3xl p-5 space-y-3">
        <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2"><PenLine className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" /> ١. عنوان الاختبار ولمن يُرسل</h3>
        <input
          value={title}
          onChange={(e) => {
            const v = e.target.value;
            setTitle(v);
            titleTouchedRef.current = v.trim().length > 0;
          }}
          maxLength={120}
          placeholder="بيتكتب تلقائي من المادة والدروس"
          className={inputCls}
          data-testid="quiz-title"
        />
        <div className="flex flex-wrap gap-2">
          {kids.map((c) => {
            const on = childIds.includes(c.id);
            const blocked = Boolean(lib) && c.library_id !== lib;
            return (
              <button
                key={c.id}
                type="button"
                disabled={blocked}
                title={blocked ? "صف مختلف: اعمل اختبارًا منفصلًا" : ""}
                onClick={() => toggleChild(c.id)}
                data-testid={`quiz-child-${c.id}`}
                className={`min-h-[44px] px-4 rounded-2xl border-2 text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  on ? "border-[#7A4FB5] bg-[#7A4FB5]/10 text-[#7A4FB5]" : "border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B]"
                }`}
              >
                {on ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-[#8B8172]" />}
                <span>{c.avatar}</span>
                <span>{c.name}</span>
                <span className="text-[11px] font-bold opacity-70">{c.grade_level}</span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-[#5C6370]">الأطفال في نفس الصف فقط يمكن جمعهم في اختبار واحد (لأن الأسئلة من مكتبة الصف).</p>
      </section>

      <section className="tactile-card rounded-3xl p-5 space-y-3">
        <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2"><BookOpen className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" /> ٢. المادة والدروس</h3>
        {!firstChild ? (
          <p className="text-sm font-bold text-[#5C6370]">اختر طفلًا أولًا لعرض مواد صفه.</p>
        ) : subjects === null ? (
          <div className="h-16 rounded-2xl bg-[#F2EADB] animate-pulse" />
        ) : subjects.length === 0 ? (
          <p className="text-sm font-bold text-[#5C6370]">لا توجد مواد في مكتبة هذا الصف بعد.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {subjects.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSubjectId(s.id);
                    setUnitIds([]);
                  }}
                  className={`min-h-[44px] px-4 rounded-2xl border-2 text-sm font-bold cursor-pointer ${
                    s.id === subjectId ? "border-[#7A4FB5] bg-[#7A4FB5]/10 text-[#7A4FB5]" : "border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B]"
                  }`}
                >
                  {s.name} <span className="text-xs opacity-70">({s.questions})</span>
                </button>
              ))}
            </div>
            {subject && subject.units.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold text-[#1F242B]">الدروس / الوحدات</span>
                  <button type="button" onClick={() => setUnitIds([])} className="text-xs font-bold text-[#2457A7] cursor-pointer">
                    {unitIds.length ? "كل الدروس" : "✓ كل الدروس"}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {subject.units.map((u) => {
                    const on = unitIds.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleUnit(u.id)}
                        className={`min-h-[44px] px-3 py-2 rounded-2xl border text-right text-sm font-bold flex items-center gap-2 cursor-pointer ${
                          on ? "border-[#7A4FB5] bg-[#7A4FB5]/8 text-[#1F242B]" : "border-[#E4D9C8] bg-[#FAF6EE] text-[#1F242B]"
                        }`}
                      >
                        {on ? <CheckSquare className="w-4 h-4 text-[#7A4FB5] shrink-0" /> : <Square className="w-4 h-4 text-[#8B8172] shrink-0" />}
                        <span className="flex-1 min-w-0 truncate">{u.name}</span>
                        <span className="text-xs text-[#5C6370]">{u.questions}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <section className="tactile-card rounded-3xl p-5 space-y-3">
        <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2"><HelpCircle className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" /> ٣. الأسئلة</h3>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-[#1F242B]">عدد الأسئلة العشوائية من البنك:</span>
          {[0, 5, 10, 15, 20].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setBankCount(n)}
              className={`min-h-[40px] min-w-[44px] px-3 rounded-xl border-2 text-sm font-bold cursor-pointer ${
                n === bankCount ? "border-[#7A4FB5] bg-[#7A4FB5]/10 text-[#7A4FB5]" : "border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B]"
              }`}
            >
              {n}
            </button>
          ))}
          <input
            type="number"
            min={0}
            max={50}
            value={bankCount}
            onChange={(e) => setBankCount(Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
            className="w-20 px-3 py-2 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold text-center"
            aria-label="عدد الأسئلة"
            data-testid="quiz-bank-count"
          />
        </div>
        {subject && <p className="text-xs text-[#5C6370]">المتاح في اختيارك: {available} سؤال اختياري{bankCount > available ? ` (سيتم سحب ${available} فقط)` : ""} — الأسئلة كلها اختيار من متعدد أو صح وخطأ (بدون كتابة).</p>}

        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-extrabold text-[#1F242B]">أسئلة اختيار من متعدد من تأليفك (اختياري)</span>
            <button type="button" onClick={() => setCustom((l) => [...l, emptyQ()])} className="tactile-btn tactile-btn-soft min-h-[40px] px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer" data-testid="quiz-add-custom">
              <Plus className="w-4 h-4" /> أضف سؤالًا
            </button>
          </div>
          {custom.map((q, i) => (
            <div key={i} className="p-4 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] space-y-2" data-testid={`quiz-custom-${i}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#5C6370]">سؤال {i + 1}</span>
                <button type="button" onClick={() => setCustom((l) => l.filter((_, idx) => idx !== i))} aria-label="حذف السؤال" className="text-[#C93B3B] cursor-pointer">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <textarea value={q.prompt} onChange={(e) => updQ(i, { prompt: e.target.value })} rows={2} maxLength={300} placeholder="نص السؤال" className={inputCls} />
              <div className="space-y-1.5">
                {q.options.map((o, j) => (
                  <label key={j} className="flex items-center gap-2">
                    <input type="radio" name={`correct-${i}`} checked={q.correct === j} onChange={() => updQ(i, { correct: j })} className="w-4 h-4 accent-[#146B5E] shrink-0" aria-label={`الإجابة الصحيحة ${j + 1}`} />
                    <input value={o} onChange={(e) => updOpt(i, j, e.target.value)} maxLength={160} placeholder={`الاختيار ${j + 1}${q.correct === j ? " (الصحيح)" : ""}`} className={inputCls} />
                  </label>
                ))}
              </div>
              <input value={q.explanation} onChange={(e) => updQ(i, { explanation: e.target.value })} maxLength={400} placeholder="شرح الإجابة (اختياري، يظهر للطفل بعد التسليم)" className={inputCls} />
            </div>
          ))}
        </div>
      </section>

      <section className="tactile-card rounded-3xl p-5 space-y-3">
        <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2"><CalendarClock className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" /> ٤. الموعد والوقت (اختياريان)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-xs font-bold text-[#5C6370]">آخر موعد للتسليم</span>
            <DateField testId="quiz-due" value={dueDate} onChange={setDueDate} yearFrom={2025} yearTo={2028} selectClassName={inputCls} />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-bold text-[#5C6370]">الوقت المحدد بالدقائق (فارغ = بلا وقت)</span>
            <input type="number" min={1} max={180} value={timeLimit} onChange={(e) => setTimeLimit(e.target.value)} placeholder="مثال: 15" className={inputCls} data-testid="quiz-time" />
          </label>
        </div>
      </section>

      <div className="tactile-card rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm font-bold text-[#1F242B]">
          {totalQ} سؤال ({drawn} من البنك + {validCustom.length} من تأليفك) • {childIds.length} {childIds.length === 1 ? "طفل" : "أطفال"}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="tactile-btn tactile-btn-soft min-h-[44px] px-5 rounded-2xl text-sm font-bold cursor-pointer">إلغاء</button>
          <button type="button" onClick={submit} disabled={busy} data-testid="quiz-send" className="tactile-btn tactile-btn-primary min-h-[44px] px-6 rounded-2xl text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer">
            <Send className="w-4 h-4" /> {busy ? "جارٍ الإرسال..." : "أرسل الاختبار"}
          </button>
        </div>
      </div>
      {error && <p role="alert" className="text-sm font-bold text-[#C93B3B]">{error}</p>}
    </div>
  );
}

function QuizResults({ quizId, onArchived }: { quizId: string; onArchived: () => void }) {
  const [detail, setDetail] = useState<QuizDetail | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch(`/api/parent-quizzes/${quizId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("x"))))
      .then((j) => setDetail(j.quiz))
      .catch(() => setFailed(true));
  }, [quizId]);
  if (failed) return <p className="text-sm font-bold text-[#C93B3B]">تعذر تحميل النتائج.</p>;
  if (!detail) return <div className="h-24 rounded-2xl bg-[#F2EADB] animate-pulse" />;
  return (
    <div className="space-y-3" data-testid="quiz-results">
      {detail.children.map((c) => (
        <div key={c.assignment_id} className="p-4 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] space-y-2" data-testid={`quiz-result-${c.child_id}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-extrabold text-[#1F242B]">{c.avatar} {c.name}</div>
            {c.status === "done" ? (
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                <span className="px-2.5 py-1 rounded-full text-sm font-extrabold" style={{ background: `${tone(c.pct)}1f`, color: tone(c.pct) }}>{c.score} من {c.total} ({c.pct}٪)</span>
                {(c.attempts_count || 0) > 1 && (
                  <span className="px-2.5 py-1 rounded-full bg-[#7A4FB5]/12 text-[#7A4FB5]">
                    {c.attempts_count} محاولات • الأفضل {c.best_pct}٪
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-full bg-[#F2EADB] text-[#5C6370] inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {formatClock(c.duration_sec)}</span>
                {c.late && <span className="px-2.5 py-1 rounded-full bg-[#C93B3B]/10 text-[#C93B3B]">سُلّم متأخرًا</span>}
                {c.timed_out && <span className="px-2.5 py-1 rounded-full bg-[#C93B3B]/10 text-[#C93B3B]">تجاوز الوقت</span>}
                {c.finished_at && <span className="text-[#5C6370]">{fmtDate(c.finished_at)}</span>}
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <StatusChip c={c} />
                {c.overdue && <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-[#C93B3B]/10 text-[#C93B3B]">فات الموعد</span>}
              </div>
            )}
          </div>
          {c.attempts && c.attempts.length > 1 && (
            <div className="flex flex-wrap gap-1.5 text-[11px] font-bold text-[#5C6370]">
              {c.attempts.map((att) => (
                <span key={att.attempt_no} className="px-2 py-0.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8]">
                  المحاولة {att.attempt_no}: {att.score}/{att.total} ({att.pct}٪)
                </span>
              ))}
            </div>
          )}
          {c.status === "done" && (
            c.wrong.length === 0 ? (
              <p className="text-sm font-bold text-[#146B5E]">أجاب على كل الأسئلة بشكل صحيح 🌟</p>
            ) : (
              <div className="space-y-2">
                <div className="text-xs font-extrabold text-[#5C6370]">الأسئلة التي أخطأ فيها ({c.wrong.length})</div>
                {c.wrong.map((w, i) => (
                  <div key={w.id} className="p-3 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] space-y-1 text-sm">
                    <div className="text-[11px] font-bold text-[#5C6370]">{i + 1}. {w.unit_name}</div>
                    <div className="font-bold text-[#1F242B] leading-relaxed">{w.prompt}</div>
                    <div className="flex items-start gap-1.5 text-[#C93B3B] font-bold"><XCircle className="w-4 h-4 mt-0.5 shrink-0" /> إجابته: {w.given || "لم يجب"}</div>
                    <div className="flex items-start gap-1.5 text-[#146B5E] font-bold"><CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> الصحيح: {w.correct_answer}</div>
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      ))}
      <div className="flex flex-wrap justify-between items-center gap-2">
        <Link
          href={`/quizzes/print/${quizId}`}
          className="tactile-btn tactile-btn-soft min-h-[44px] px-4 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1.5"
          data-testid="quiz-print-link"
        >
          <Printer className="w-4 h-4" /> اطبع ورقة الاختبار / احفظ PDF
        </Link>
        <button
          type="button"
          onClick={async () => {
            if (!window.confirm("إخفاء هذا الاختبار من القائمة ومن الأطفال؟ لن تُحذف أي بيانات.")) return;
            const r = await fetch(`/api/parent-quizzes/${quizId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "archive" }) });
            if (r.ok) onArchived();
          }}
          className="text-xs font-bold text-[#8B8172] hover:text-[#C93B3B] cursor-pointer"
        >
          إخفاء الاختبار
        </button>
      </div>
    </div>
  );
}

export function ParentQuizzesTab() {
  const { activeChild } = useApp();
  const [data, setData] = useState<{ quizzes: QuizListItem[]; children: ChildOpt[]; isOwner: boolean; flag?: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [homeworkPhoto, setHomeworkPhoto] = useState(false);
  const [openId, setOpenId] = useState("");
  const [notice, setNotice] = useState("");
  const [flagBusy, setFlagBusy] = useState(false);

  const fetchQuizzes = useCallback(async () => {
    const res = await fetch("/api/parent-quizzes", { cache: "no-store" }).catch(() => null);
    if (!res || !res.ok) return null;
    return (await res.json()) as { quizzes: QuizListItem[]; children: ChildOpt[]; isOwner: boolean; flag?: string };
  }, []);

  const load = useCallback(async () => {
    const json = await fetchQuizzes();
    if (!json) {
      setFailed(true);
      return;
    }
    setData(json);
    setFailed(false);
  }, [fetchQuizzes]);

  useEffect(() => {
    let alive = true;
    fetchQuizzes().then((json) => {
      if (!alive) return;
      if (!json) {
        setFailed(true);
        return;
      }
      setData(json);
      setFailed(false);
    });
    return () => {
      alive = false;
    };
  }, [fetchQuizzes]);

  const toggleEveryone = async (on: boolean) => {
    const msg = on
      ? "تفعيل الميزة لكل أولياء الأمور؟ سيرى كل ولي أمر قسم «اختبارات الأولاد» ويمكنه إرسال اختبارات لأطفاله."
      : "إيقاف الميزة عن بقية أولياء الأمور؟ ستبقى لك أنت فقط.";
    if (!window.confirm(msg)) return;
    setFlagBusy(true);
    await fetch("/api/parent-quizzes/flag", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ everyone: on }) }).catch(() => null);
    await load();
    setFlagBusy(false);
  };

  if (failed) return <div className="tactile-card rounded-3xl p-6 text-center text-sm font-bold text-[#5C6370]">تعذر تحميل الاختبارات.</div>;
  if (!data) return <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;

  if (homeworkPhoto) {
    return (
      <HomeworkPhotoQuestions
        kids={data.children}
        defaultChildId={data.children.find((c) => c.id === activeChild?.id)?.id || ""}
        onCancel={() => setHomeworkPhoto(false)}
        onCreated={(msg) => {
          setNotice(msg);
          setHomeworkPhoto(false);
          load();
        }}
      />
    );
  }

  if (creating) {
    return (
      <CreateForm
        kids={data.children}
        defaultChildId={data.children.find((c) => c.id === activeChild?.id)?.id || ""}
        onCancel={() => setCreating(false)}
        onCreated={(msg) => {
          setNotice(msg);
          setCreating(false);
          load();
        }}
      />
    );
  }

  return (
    <div className="space-y-5" data-testid="parent-quizzes">
      <section className="tactile-card rounded-3xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#7A4FB5]/10 text-[#7A4FB5] text-xs font-bold">
            <ClipboardList className="w-3.5 h-3.5" />
            <span>اختبارات الأولاد</span>
          </div>
          <h2 className="text-xl font-extrabold text-[#1F242B] flex items-center gap-2"><ClipboardList className="w-6 h-6 text-[#7A4FB5] shrink-0" aria-hidden="true" /> اختبر أطفالك بأسئلة من مكتبة الصف أو من تأليفك</h2>
          <p className="text-sm text-[#5C6370]">يصل الاختبار إلى حساب الطفل، ويُصحَّح تلقائيًا، وتظهر لك النتيجة والأسئلة التي أخطأ فيها.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setHomeworkPhoto(true)} data-testid="quiz-homework-photo" className="tactile-btn tactile-btn-soft min-h-[48px] px-5 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer">
            <Camera className="w-4 h-4" /> أسئلة من صورة الواجب
          </button>
          <button type="button" onClick={() => setCreating(true)} data-testid="quiz-new" className="tactile-btn tactile-btn-primary min-h-[48px] px-5 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer">
            <Plus className="w-4 h-4" /> اختبار جديد
          </button>
        </div>
      </section>

      {data.isOwner && (
        <section className="tactile-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-2 border-[#9A6B16]/25" data-testid="quiz-flag">
          <div className="flex items-center gap-2 text-sm font-bold text-[#1F242B]">
            {data.flag === "off" ? <EyeOff className="w-4 h-4 text-[#9A6B16]" /> : <Eye className="w-4 h-4 text-[#146B5E]" />}
            {data.flag === "off"
              ? "الميزة تجريبية: ظاهرة لك أنت فقط ولأطفالك الذين ترسل لهم اختبارات."
              : data.flag === "env"
                ? "الميزة مفعّلة لكل أولياء الأمور (من إعداد السيرفر)."
                : "الميزة مفعّلة لكل أولياء الأمور."}
          </div>
          {data.flag === "off" && (
            <button type="button" disabled={flagBusy} onClick={() => toggleEveryone(true)} className="tactile-btn tactile-btn-soft min-h-[40px] px-4 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50">
              فعّلها لكل أولياء الأمور
            </button>
          )}
          {data.flag === "setting" && (
            <button type="button" disabled={flagBusy} onClick={() => toggleEveryone(false)} className="tactile-btn tactile-btn-soft min-h-[40px] px-4 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50">
              أعدها لي فقط
            </button>
          )}
        </section>
      )}

      {notice && (
        <div role="status" className="rounded-2xl bg-[#146B5E]/10 border border-[#146B5E]/30 px-4 py-3 text-sm font-bold text-[#146B5E]" data-testid="quiz-notice">{notice}</div>
      )}

      {data.quizzes.length === 0 ? (
        <div className="tactile-card rounded-3xl p-8 text-center text-sm font-bold text-[#5C6370]">لم ترسل أي اختبار بعد. اضغط «اختبار جديد» للبدء.</div>
      ) : (
        <div className="space-y-3">
          {data.quizzes.map((q) => {
            const open = openId === q.id;
            const done = q.children.filter((c) => c.status === "done").length;
            return (
              <section key={q.id} className="tactile-card rounded-3xl p-4 sm:p-5 space-y-3" data-testid={`quiz-card-${q.id}`}>
                <button type="button" onClick={() => setOpenId(open ? "" : q.id)} className="w-full text-right flex flex-wrap items-center justify-between gap-3 cursor-pointer">
                  <div className="space-y-1 min-w-0">
                    <div className="font-extrabold text-[#1F242B] truncate">{q.title}</div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#5C6370]">
                      <span className="px-2 py-0.5 rounded-full bg-[#F2EADB]">{q.subject_name}</span>
                      <span>{q.total} سؤال</span>
                      {q.time_limit_sec ? <span>• {Math.round(q.time_limit_sec / 60)} دقيقة</span> : null}
                      {q.due_at ? <span>• التسليم: {fmtDate(q.due_at)}</span> : null}
                      <span>• أُنشئ {fmtDate(q.created_at)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {q.children.map((c) => (
                        <span key={c.assignment_id} className="inline-flex items-center gap-1 text-xs font-bold text-[#1F242B]">
                          <span>{c.avatar}</span>
                          <StatusChip c={c} />
                        </span>
                      ))}
                    </div>
                    <span className="text-xs font-bold text-[#5C6370]">{done}/{q.children.length}</span>
                    {open ? <ChevronUp className="w-4 h-4 text-[#5C6370]" /> : <ChevronDown className="w-4 h-4 text-[#5C6370]" />}
                  </div>
                </button>
                {open && (
                  <QuizResults
                    quizId={q.id}
                    onArchived={() => {
                      setOpenId("");
                      load();
                    }}
                  />
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
