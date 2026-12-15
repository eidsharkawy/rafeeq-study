"use client";

import React, { useState } from "react";
import {
  Award,
  BarChart3,
  CalendarClock,
  Download,
  Pause,
  Play,
  Plus,
  Trash2,
  Trophy,
} from "lucide-react";

/**
 * Teacher-classes phase 2 sections for «/teacher»: recurring quiz schedules,
 * class competitions with leaderboards, certificates, and the weekly report
 * + CSV export. Same palette/cards as phase 1; first names only everywhere.
 */

export interface ScheduleRow {
  id: string;
  title: string;
  cadence: string;
  weekday: number | null;
  month_day: number | null;
  bank_count: number;
  custom_count: number;
  time_limit_min: number | null;
  due_days: number;
  active: boolean;
  next_occurrence_day: string | null;
  quizzes_created: number;
  last_run: { occurrence_day: string; status: string; quiz_id: string | null } | null;
}
export interface CompetitionRow {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  status: "upcoming" | "running" | "ended";
  leaderboard: Array<{
    rank: number | null;
    first_name: string;
    avatar: string;
    grade_level: string;
    done: boolean;
    best_score: number | null;
    total: number | null;
    best_pct: number | null;
  }>;
}
export interface CertificateRow {
  id: string;
  first_name: string;
  avatar: string;
  title: string;
  reason: string;
  issued_at: string;
}
export interface WeeklyReport {
  week_quizzes: number;
  submissions: number;
  average_pct: number | null;
  most_active_first_name: string | null;
  most_active_submissions: number;
}
interface StudentRow {
  member_id: string;
  first_name: string;
  avatar: string;
}
interface SubjectOption {
  id: string;
  name: string;
  questions: number;
  units: Array<{ id: string; name: string; questions: number }>;
}
interface CustomDraft {
  prompt: string;
  options: string[];
  correct: number;
}

const inputCls =
  "w-full px-4 py-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold text-[#1F242B] outline-none focus:border-[#2457A7]";
const labelCls = "block text-xs font-extrabold text-[#1F242B] mb-1.5";
const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const COMP_STATUS: Record<CompetitionRow["status"], { label: string; cls: string }> = {
  upcoming: { label: "قادمة", cls: "bg-[#2457A7]/12 text-[#2457A7]" },
  running: { label: "شغالة دلوقتي", cls: "bg-[#146B5E]/12 text-[#146B5E]" },
  ended: { label: "انتهت", cls: "bg-[#5C6370]/15 text-[#5C6370]" },
};

function useTemplate() {
  const [subjectId, setSubjectId] = useState("");
  const [unitIds, setUnitIds] = useState<string[]>([]);
  const [bankCount, setBankCount] = useState(5);
  const [custom, setCustom] = useState<CustomDraft[]>([]);
  const [timeLimit, setTimeLimit] = useState("");
  const payload = () => ({
    subject_id: subjectId,
    unit_ids: unitIds,
    bank_count: subjectId ? bankCount : 0,
    custom: custom.map((c) => ({ prompt: c.prompt, options: c.options, correct: c.correct })),
    time_limit_min: timeLimit ? Number(timeLimit) : null,
  });
  const valid = (subjectId ? bankCount : 0) + custom.length > 0;
  const reset = () => {
    setCustom([]);
  };
  return {
    subjectId, setSubjectId, unitIds, setUnitIds, bankCount, setBankCount,
    custom, setCustom, timeLimit, setTimeLimit, payload, valid, reset,
  };
}
type TemplateState = ReturnType<typeof useTemplate>;

function TemplateEditor({
  idPrefix,
  t,
  subjects,
  bankAvailable,
}: {
  idPrefix: string;
  t: TemplateState;
  subjects: SubjectOption[];
  bankAvailable: boolean;
}) {
  const subject = subjects.find((s) => s.id === t.subjectId);
  return (
    <div className="space-y-3">
      <div className="grid sm:grid-cols-3 gap-3">
        <div className="sm:col-span-1">
          <label className={labelCls} htmlFor={`${idPrefix}-subject`}>مادة بنك الأسئلة</label>
          <select
            id={`${idPrefix}-subject`}
            className={inputCls}
            value={t.subjectId}
            disabled={!bankAvailable}
            onChange={(e) => { t.setSubjectId(e.target.value); t.setUnitIds([]); }}
          >
            <option value="">من غير بنك (مكتوبة بس)</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name} ({s.questions} سؤال)</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor={`${idPrefix}-bank`}>أسئلة من البنك</label>
          <input id={`${idPrefix}-bank`} type="number" min={0} max={50} className={inputCls}
            value={t.bankCount} disabled={!t.subjectId}
            onChange={(e) => t.setBankCount(Math.max(0, Math.min(50, Number(e.target.value) || 0)))} />
        </div>
        <div>
          <label className={labelCls} htmlFor={`${idPrefix}-time`}>الوقت (دقيقة)</label>
          <input id={`${idPrefix}-time`} type="number" min={1} max={180} className={inputCls}
            value={t.timeLimit} placeholder="من غير حد" onChange={(e) => t.setTimeLimit(e.target.value)} />
        </div>
      </div>
      {subject && subject.units.length > 0 && (
        <div>
          <span className={labelCls}>الدروس (سيبها فاضية = المادة كلها)</span>
          <div className="flex flex-wrap gap-2">
            {subject.units.map((u) => {
              const on = t.unitIds.includes(u.id);
              return (
                <button key={u.id} type="button" aria-pressed={on}
                  onClick={() => t.setUnitIds(on ? t.unitIds.filter((x) => x !== u.id) : [...t.unitIds, u.id])}
                  className={`px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px] ${on ? "bg-[#2457A7] text-[#FFFDF9]" : "bg-[#FAF6EE] border border-[#E4D9C8] text-[#1F242B]"}`}>
                  {u.name} ({u.questions})
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className={labelCls}>أسئلة مكتوبة بإيدك ({t.custom.length})</span>
          <button type="button"
            onClick={() => t.setCustom([...t.custom, { prompt: "", options: ["", "", "", ""], correct: 0 }])}
            className="tactile-btn tactile-btn-soft px-3 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px]">
            <Plus className="w-3.5 h-3.5" /> ضيف سؤال
          </button>
        </div>
        {t.custom.map((c, i) => (
          <div key={i} className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-3.5 space-y-2.5">
            <div className="flex gap-2">
              <input className={inputCls} value={c.prompt} placeholder={`نص السؤال ${i + 1}`}
                aria-label={`نص السؤال ${i + 1}`}
                onChange={(e) => t.setCustom(t.custom.map((x, j) => (j === i ? { ...x, prompt: e.target.value } : x)))} />
              <button type="button" aria-label="حذف السؤال"
                onClick={() => t.setCustom(t.custom.filter((_, j) => j !== i))}
                className="shrink-0 w-11 rounded-xl bg-[#C93B3B]/10 text-[#C93B3B] flex items-center justify-center cursor-pointer min-h-[44px]">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              {c.options.map((opt, k) => (
                <label key={k} className="flex items-center gap-2 min-w-0">
                  <input type="radio" name={`${idPrefix}-correct-${i}`} checked={c.correct === k}
                    onChange={() => t.setCustom(t.custom.map((x, j) => (j === i ? { ...x, correct: k } : x)))}
                    aria-label={`الاختيار ${k + 1} هو الصحيح`} className="w-5 h-5 shrink-0 accent-[#146B5E]" />
                  <input className={inputCls} value={opt}
                    placeholder={`اختيار ${k + 1}${k === c.correct ? " (الصح ✓)" : ""}`}
                    aria-label={`اختيار ${k + 1} للسؤال ${i + 1}`}
                    onChange={(e) => t.setCustom(t.custom.map((x, j) => (j === i ? { ...x, options: x.options.map((o, m) => (m === k ? e.target.value : o)) } : x)))} />
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function Phase2Sections({
  classId,
  schedules,
  competitions,
  certificates,
  weeklyReport,
  students,
  subjects,
  bankAvailable,
  busy,
  act,
}: {
  classId: string;
  schedules: ScheduleRow[];
  competitions: CompetitionRow[];
  certificates: CertificateRow[];
  weeklyReport: WeeklyReport;
  students: StudentRow[];
  subjects: SubjectOption[];
  bankAvailable: boolean;
  busy: string;
  act: (key: string, fn: () => Promise<Response>, okMsg?: string) => Promise<unknown>;
}) {
  // schedule form
  const [schTitle, setSchTitle] = useState("");
  const [cadence, setCadence] = useState<"weekly" | "monthly">("weekly");
  const [weekday, setWeekday] = useState(6);
  const [monthDay, setMonthDay] = useState(1);
  const [dueDays, setDueDays] = useState(3);
  const schTemplate = useTemplate();

  // competition form
  const [compTitle, setCompTitle] = useState("");
  const [compStart, setCompStart] = useState("");
  const [compEnd, setCompEnd] = useState("");
  const compTemplate = useTemplate();

  // certificate form
  const [certMember, setCertMember] = useState("");
  const [certTitle, setCertTitle] = useState("");
  const [certReason, setCertReason] = useState("");

  const post = (url: string, body: Record<string, unknown>) =>
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  return (
    <>
      {/* Weekly report + CSV */}
      <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#2457A7]" /> تقرير الفصل الأسبوعي 📊
          </h2>
          <a href={`/api/teacher/report/csv?class_id=${encodeURIComponent(classId)}`} download
            className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 min-h-[44px]">
            <Download className="w-3.5 h-3.5" /> تصدير نتائج الفصل CSV
          </a>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-center">
          {[
            { value: String(weeklyReport.week_quizzes), label: "كويزات الأسبوع" },
            { value: String(weeklyReport.submissions), label: "تسليمات الأسبوع" },
            { value: weeklyReport.average_pct === null ? "—" : `${weeklyReport.average_pct}%`, label: "متوسط الدرجات" },
            {
              value: weeklyReport.most_active_first_name || "—",
              label: weeklyReport.most_active_first_name
                ? `أنشط طالب (${weeklyReport.most_active_submissions} تسليمات)`
                : "أنشط طالب",
            },
          ].map((tile) => (
            <div key={tile.label} className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-4 min-w-0">
              <div className="text-xl font-extrabold text-[#1F242B] truncate">{tile.value}</div>
              <div className="text-[11px] font-extrabold text-[#5C6370] mt-1">{tile.label}</div>
            </div>
          ))}
        </div>
        <p className="text-xs font-bold text-[#5C6370]">
          التقرير والتصدير لبيانات الفصل بس، وبأسماء الطلاب الأولى. ملف CSV بيفتح في Excel بالعربي على طول.
        </p>
      </section>

      {/* Schedules */}
      <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-4">
        <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
          <CalendarClock className="w-5 h-5 text-[#146B5E]" /> اختبارات مجدولة متكررة 🗓️
        </h2>
        {schedules.length === 0 ? (
          <p className="text-sm font-bold text-[#5C6370]">لسه معملتش جداول. اعمل جدول أسبوعي أو شهري والكويز هيتولّد لوحده في معاده ويوصل لكل الطلاب المعتمدين.</p>
        ) : (
          <div className="space-y-2.5">
            {schedules.map((s) => (
              <div key={s.id} className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-extrabold text-[#1F242B] break-words">{s.title}</div>
                    <div className="text-xs font-bold text-[#5C6370]">
                      {s.cadence === "weekly" ? `كل ${WEEKDAYS[s.weekday ?? 0]}` : `يوم ${s.month_day} من كل شهر`}
                      {" • "}{s.bank_count > 0 ? `${s.bank_count} من البنك` : ""}{s.bank_count > 0 && s.custom_count > 0 ? " + " : ""}
                      {s.custom_count > 0 ? `${s.custom_count} مكتوبة` : ""}
                      {" • مهلة التسليم "}{s.due_days} {s.due_days === 1 ? "يوم" : "أيام"}
                      {s.time_limit_min ? ` • الوقت ${s.time_limit_min} دقيقة` : ""}
                    </div>
                    <div className="text-xs font-bold text-[#5C6370]">
                      اتولّد {s.quizzes_created} كويز
                      {s.last_run
                        ? s.last_run.status === "skipped_empty"
                          ? ` • آخر فترة (${s.last_run.occurrence_day}) اتخطت عشان الفصل كان فاضي`
                          : ` • آخر كويز بتاريخ ${s.last_run.occurrence_day}`
                        : ""}
                      {s.active && s.next_occurrence_day ? ` • الاستحقاق الجاي: ${s.next_occurrence_day}` : ""}
                    </div>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold shrink-0 ${s.active ? "bg-[#146B5E]/12 text-[#146B5E]" : "bg-[#9A6B16]/15 text-[#9A6B16]"}`}>
                    {s.active ? "شغال" : "موقوف"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {s.active ? (
                    <button type="button" disabled={busy === s.id}
                      onClick={() => act(s.id, () => fetch("/api/teacher/schedules", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: s.id, action: "pause" }) }), "اتوقف الجدول. مش هيتولّد كويزات جديدة لحد ما تشغله")}
                      className="px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px] bg-[#9A6B16]/12 text-[#9A6B16] disabled:opacity-50">
                      <Pause className="w-3.5 h-3.5" /> إيقاف
                    </button>
                  ) : (
                    <button type="button" disabled={busy === s.id}
                      onClick={() => act(s.id, () => fetch("/api/teacher/schedules", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: s.id, action: "resume" }) }), "الجدول اشتغل تاني من النهاردة")}
                      className="px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px] bg-[#146B5E] text-[#FFFDF9] disabled:opacity-50">
                      <Play className="w-3.5 h-3.5" /> تشغيل
                    </button>
                  )}
                  <button type="button" disabled={busy === s.id}
                    onClick={() => act(s.id, () => fetch("/api/teacher/schedules", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: s.id, action: "delete" }) }), "اتحذف الجدول. الكويزات اللي اتولّدت قبل كده زي ما هي")}
                    className="px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px] bg-[#C93B3B]/10 text-[#C93B3B] disabled:opacity-50">
                    <Trash2 className="w-3.5 h-3.5" /> حذف
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="rounded-2xl border border-dashed border-[#146B5E]/40 p-4 space-y-3">
          <h3 className="font-extrabold text-[#1F242B]">جدول جديد</h3>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="sch-title">عنوان الاختبار</label>
              <input id="sch-title" className={inputCls} value={schTitle} onChange={(e) => setSchTitle(e.target.value)} placeholder="مثال: اختبار الرياضيات الأسبوعي" />
            </div>
            <div>
              <label className={labelCls} htmlFor="sch-cadence">التكرار</label>
              <select id="sch-cadence" className={inputCls} value={cadence} onChange={(e) => setCadence(e.target.value as "weekly" | "monthly")}>
                <option value="weekly">أسبوعي</option>
                <option value="monthly">شهري</option>
              </select>
            </div>
            {cadence === "weekly" ? (
              <div>
                <label className={labelCls} htmlFor="sch-weekday">يوم الأسبوع</label>
                <select id="sch-weekday" className={inputCls} value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>
                  {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </select>
              </div>
            ) : (
              <div>
                <label className={labelCls} htmlFor="sch-monthday">يوم من الشهر</label>
                <input id="sch-monthday" type="number" min={1} max={31} className={inputCls} value={monthDay}
                  onChange={(e) => setMonthDay(Math.max(1, Math.min(31, Number(e.target.value) || 1)))} />
              </div>
            )}
            <div>
              <label className={labelCls} htmlFor="sch-due">مهلة التسليم (أيام)</label>
              <input id="sch-due" type="number" min={0} max={30} className={inputCls} value={dueDays}
                onChange={(e) => setDueDays(Math.max(0, Math.min(30, Number(e.target.value) || 0)))} />
            </div>
          </div>
          <TemplateEditor idPrefix="sch" t={schTemplate} subjects={subjects} bankAvailable={bankAvailable} />
          <button type="button" disabled={busy === "schedule" || !schTitle.trim() || !schTemplate.valid}
            onClick={() => act("schedule", () => post("/api/teacher/schedules", {
              ...schTemplate.payload(), class_id: classId, title: schTitle, cadence,
              weekday: cadence === "weekly" ? weekday : null,
              month_day: cadence === "monthly" ? monthDay : null,
              due_days: dueDays,
            }), "اتعمل الجدول 🗓️ الكويز هيتولّد في معاده لوحده").then((json) => { if (json) { setSchTitle(""); schTemplate.reset(); } })}
            className="tactile-btn tactile-btn-primary px-5 py-3 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 min-h-[48px]">
            <CalendarClock className="w-4 h-4" /> إنشاء الجدول
          </button>
        </div>
      </section>

      {/* Competitions */}
      <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-4">
        <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
          <Trophy className="w-5 h-5 text-[#E6A817]" /> مسابقات الفصل 🏆
        </h2>
        {competitions.length === 0 ? (
          <p className="text-sm font-bold text-[#5C6370]">لسه معملتش مسابقات. المسابقة كويز بتصحيح تلقائي ولوحة ترتيب بأفضل درجة، والطالب يشوف أعلى 3 وترتيبه.</p>
        ) : (
          competitions.map((c) => (
            <div key={c.id} className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-extrabold text-[#1F242B] break-words">{c.title}</div>
                  <div className="text-xs font-bold text-[#5C6370]">{fmtDateTime(c.starts_at)} ← {fmtDateTime(c.ends_at)}</div>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold shrink-0 ${COMP_STATUS[c.status].cls}`}>{COMP_STATUS[c.status].label}</span>
              </div>
              {c.leaderboard.length === 0 ? (
                <p className="text-xs font-bold text-[#5C6370]">مفيش طلاب معتمدين لسه.</p>
              ) : (
                <ol className="space-y-1.5">
                  {c.leaderboard.map((e, i) => (
                    <li key={`${e.first_name}-${i}`} className="flex items-center gap-3 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] px-3.5 py-2 min-w-0">
                      <span className="font-extrabold text-[#9A6B16] w-8 text-center shrink-0">
                        {e.rank === 1 ? "🥇" : e.rank === 2 ? "🥈" : e.rank === 3 ? "🥉" : e.rank ?? "—"}
                      </span>
                      <span className="text-xl shrink-0" aria-hidden="true">{e.avatar}</span>
                      <span className="font-extrabold text-[#1F242B] truncate">{e.first_name}</span>
                      <span className="ms-auto text-xs font-extrabold shrink-0">
                        {e.done ? <span className="text-[#146B5E]">{e.best_score}/{e.total} ({e.best_pct}%)</span> : <span className="text-[#9A6B16]">لسه ما حلّش</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ))
        )}

        <div className="rounded-2xl border border-dashed border-[#E6A817]/50 p-4 space-y-3">
          <h3 className="font-extrabold text-[#1F242B]">مسابقة جديدة</h3>
          {students.length === 0 ? (
            <p className="text-sm font-bold text-[#5C6370]">اقبل طلاب في الفصل الأول عشان تقدر تعمل مسابقة.</p>
          ) : (
            <>
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelCls} htmlFor="comp-title">عنوان المسابقة</label>
                  <input id="comp-title" className={inputCls} value={compTitle} onChange={(e) => setCompTitle(e.target.value)} placeholder="مثال: بطل الكسور" />
                </div>
                <div>
                  <label className={labelCls} htmlFor="comp-start">البداية</label>
                  <input id="comp-start" type="datetime-local" className={inputCls} value={compStart} onChange={(e) => setCompStart(e.target.value)} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="comp-end">النهاية</label>
                  <input id="comp-end" type="datetime-local" className={inputCls} value={compEnd} onChange={(e) => setCompEnd(e.target.value)} />
                </div>
              </div>
              <TemplateEditor idPrefix="comp" t={compTemplate} subjects={subjects} bankAvailable={bankAvailable} />
              <button type="button" disabled={busy === "competition" || !compTitle.trim() || !compStart || !compEnd || !compTemplate.valid}
                onClick={() => act("competition", () => post("/api/teacher/competitions", {
                  ...compTemplate.payload(), class_id: classId, title: compTitle,
                  starts_at: new Date(compStart).toISOString(),
                  ends_at: new Date(compEnd).toISOString(),
                }), "اتعملت المسابقة 🏆 هتظهر للطلاب في معادها").then((json) => { if (json) { setCompTitle(""); compTemplate.reset(); } })}
                className="tactile-btn tactile-btn-primary px-5 py-3 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 min-h-[48px]">
                <Trophy className="w-4 h-4" /> إنشاء المسابقة
              </button>
            </>
          )}
        </div>
      </section>

      {/* Certificates */}
      <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-4">
        <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
          <Award className="w-5 h-5 text-[#7A4FB5]" /> شهادات الفصل 🎓
        </h2>
        {certificates.length > 0 && (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {certificates.map((c) => (
              <div key={c.id} className="rounded-2xl bg-[#FAF6EE] border border-[#E6A817]/40 p-4 space-y-1 min-w-0">
                <div className="font-extrabold text-[#1F242B] break-words">🎓 {c.title}</div>
                <div className="text-sm font-bold text-[#5C6370] break-words">{c.avatar} {c.first_name} — {c.reason}</div>
                <div className="text-[11px] font-bold text-[#5C6370]">
                  {new Date(c.issued_at).toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric" })}
                </div>
              </div>
            ))}
          </div>
        )}
        {students.length === 0 ? (
          <p className="text-sm font-bold text-[#5C6370]">اقبل طلاب في الفصل الأول عشان تقدر تصدر شهادات.</p>
        ) : (
          <div className="rounded-2xl border border-dashed border-[#7A4FB5]/40 p-4 space-y-3">
            <h3 className="font-extrabold text-[#1F242B]">شهادة جديدة</h3>
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className={labelCls} htmlFor="cert-student">الطالب</label>
                <select id="cert-student" className={inputCls} value={certMember} onChange={(e) => setCertMember(e.target.value)}>
                  <option value="">اختر طالب</option>
                  {students.map((s) => (
                    <option key={s.member_id} value={s.member_id}>{s.avatar} {s.first_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="cert-title">عنوان الشهادة</label>
                <input id="cert-title" className={inputCls} value={certTitle} onChange={(e) => setCertTitle(e.target.value)} placeholder="مثال: نجم الأسبوع" />
              </div>
              <div>
                <label className={labelCls} htmlFor="cert-reason">السبب</label>
                <input id="cert-reason" className={inputCls} value={certReason} onChange={(e) => setCertReason(e.target.value)} placeholder="مثال: أعلى درجة في اختبار الكسور" />
              </div>
            </div>
            <button type="button" disabled={busy === "certificate" || !certMember || !certTitle.trim() || !certReason.trim()}
              onClick={() => act("certificate", () => post("/api/teacher/certificates", {
                class_id: classId, member_id: certMember, title: certTitle, reason: certReason,
              }), "اتصدرت الشهادة 🎓 الطالب وولي أمره هيشوفوها").then((json) => { if (json) { setCertTitle(""); setCertReason(""); } })}
              className="tactile-btn tactile-btn-primary px-5 py-3 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 min-h-[48px]">
              <Award className="w-4 h-4" /> إصدار الشهادة
            </button>
          </div>
        )}
      </section>
    </>
  );
}
