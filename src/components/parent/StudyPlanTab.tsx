"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { DateField } from "@/components/DateField";
import { AlertTriangle, ArrowDown, ArrowUp, CalendarCheck, CheckCircle2, Eye, EyeOff, Flame, Lock, Plus, Repeat, RotateCcw, SkipForward, X, CalendarDays, Sun } from "lucide-react";
import type { ItemProgress, PlanItemView, PlanSettings, TodayPayload } from "@/lib/study-plan";
import { useApp } from "../AppProvider";

interface SubjectView { id: string; name: string; subject_type: string; color: string; lessons: number; included: boolean; per_day: number }
interface WeekDay { day: string; weekday: string; isStudyDay: boolean; isToday: boolean; items: PlanItemView[] }
interface PlanData {
  child: { id: string; name: string; avatar: string; grade_level: string };
  plan: PlanSettings | null;
  visibleToChild: boolean;
  subjects: SubjectView[];
  today: TodayPayload | null;
  week: { from: string; to: string; days: WeekDay[]; planned: number; done: number } | null;
  overdue: PlanItemView[];
  streak: number;
  isOwner?: boolean;
}
interface LessonOpt { id: string; name: string; group: string; hasContent: boolean; planned: { day: string; status: string } | null }

const DAY_NAMES: Array<{ n: number; label: string }> = [
  { n: 6, label: "السبت" }, { n: 0, label: "الأحد" }, { n: 1, label: "الإثنين" }, { n: 2, label: "الثلاثاء" },
  { n: 3, label: "الأربعاء" }, { n: 4, label: "الخميس" }, { n: 5, label: "الجمعة" },
];
const shortDate = (day: string) => new Date(`${day}T12:00:00+03:00`).toLocaleDateString("ar-EG", { day: "numeric", month: "short", timeZone: "Asia/Riyadh" });
const STATUS_LABEL: Record<string, string> = { pending: "لسه", done: "خلّص ✓", skipped: "متخطّى", no_content: "بدون محتوى" };

function progressText(p: ItemProgress | null, threshold: number): string {
  if (!p) return "";
  const parts: string[] = [];
  if (p.needSummary) parts.push(p.summaryDone ? "الملخص ✓" : "الملخص ✗");
  if (p.needQuiz) parts.push(p.quizBest !== null ? `الأسئلة ${p.quizBest}%${p.quizOk ? " ✓" : ` (المطلوب ${threshold}%)`}` : "الأسئلة ✗");
  if (p.needCards) parts.push(p.cardsDone ? "البطاقات ✓" : "البطاقات ✗");
  if (p.needWords) parts.push(p.wordsDone ? "التدريب ✓" : "التدريب ✗");
  return parts.join(" · ");
}

async function post(url: string, body: unknown, method = "POST") {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  return { ok: res.ok, error: (j as { error?: string }).error || "" };
}

export function StudyPlanTab() {
  const { childrenList, activeChild, isOwner } = useApp();
  const [childId, setChildId] = useState<string>("");
  // Default to the active / first child as soon as one is known: adjust
  // during render (prev-prop pattern) instead of inside an effect. Once
  // a child is chosen (here or by click) the default no longer applies.
  if (!childId && (activeChild?.id || childrenList[0]?.id)) {
    setChildId(activeChild?.id || childrenList[0]?.id);
  }
  // Plan payload is tagged with its child, and "loading" means the
  // current child's fetch has not settled yet: both derived during
  // render instead of an effect resetting them on every child switch.
  const [loadedData, setLoadedData] = useState<{ childId: string; data: PlanData } | null>(null);
  const data = loadedData && loadedData.childId === childId ? loadedData.data : null;
  const [settledFor, setSettledFor] = useState("");
  const loading = childId ? settledFor !== childId : true;
  const [flag, setFlag] = useState<string | undefined>(undefined);
  const [flagBusy, setFlagBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [picker, setPicker] = useState<null | { mode: "swap"; item: PlanItemView } | { mode: "add"; day: string }>(null);

  useEffect(() => {
    if (!isOwner) return;
    fetch("/api/study-plan", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setFlag(j.flag))
      .catch(() => {});
  }, [isOwner]);

  const fetchPlan = useCallback(async (): Promise<PlanData | null> => {
    if (!childId) return null;
    const res = await fetch(`/api/study-plan?childId=${encodeURIComponent(childId)}`, { cache: "no-store" });
    return res.ok ? ((await res.json()) as PlanData) : null;
  }, [childId]);

  const load = useCallback(async () => {
    if (!childId) return;
    const plan = await fetchPlan();
    if (plan) setLoadedData({ childId, data: plan });
    setSettledFor(childId);
  }, [childId, fetchPlan]);

  useEffect(() => {
    if (!childId) return;
    let alive = true;
    fetchPlan()
      .then((plan) => {
        if (!alive) return;
        if (plan) setLoadedData({ childId, data: plan });
        setSettledFor(childId);
      })
      .catch(() => {
        if (alive) setSettledFor(childId);
      });
    return () => {
      alive = false;
    };
  }, [childId, fetchPlan]);

  async function toggleEveryone(on: boolean) {
    setFlagBusy(true);
    await post("/api/study-plan/flag", { everyone: on });
    const r = await fetch("/api/study-plan/flag", { cache: "no-store" });
    if (r.ok) setFlag((await r.json()).flag);
    setFlagBusy(false);
  }

  async function act(body: Record<string, unknown>) {
    setMsg("");
    const r = await post("/api/study-plan/items", { childId, ...body });
    if (!r.ok) setMsg(r.error || "تعذر التنفيذ");
    await load();
  }

  const plan = data?.plan;
  const threshold = plan?.threshold ?? 60;
  const studyDaysAfterToday = useMemo(
    () => (data?.week?.days || []).filter((d) => d.isStudyDay && d.day >= (data?.today?.day || "")),
    [data]
  );

  const ItemRow = ({ it, showDay }: { it: PlanItemView; showDay?: boolean }) => (
    <li className={`rounded-xl border p-3 text-sm ${it.status === "done" ? "bg-[#F1F9F6] border-[#146B5E]/20" : it.overdue ? "bg-[#FFF3F0] border-[#C44A20]/30" : it.status === "pending" ? "bg-[#FFFDF9] border-[#E4D9C8]" : "bg-[#F6F1E7] border-[#E4D9C8] opacity-80"}`} data-testid="plan-parent-item">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold mb-1">
        <span className="px-2 py-0.5 rounded-full text-white" style={{ background: it.subject.color }}>{it.subject.name.length > 22 ? `${it.subject.name.slice(0, 22)}…` : it.subject.name}</span>
        {showDay && <span className="text-[#5C6370]">{it.weekday} {shortDate(it.day)}</span>}
        {it.overdue && <span className="px-2 py-0.5 rounded-full bg-[#C44A20] text-white">متأخر</span>}
        <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[#5C6370]">{STATUS_LABEL[it.status] || it.status}</span>
        {it.origin !== "auto" && <span className="px-2 py-0.5 rounded-full bg-[#E8EEF9] text-[#2457A7]">{it.origin === "swap" ? "بديل" : "يدوي"}</span>}
      </div>
      <p className="font-extrabold text-[#1F242B] leading-snug">{it.lesson.name}</p>
      {it.progress && it.status === "pending" && <p className="text-[11px] text-[#5C6370] mt-1 font-bold">{progressText(it.progress, threshold)}</p>}
      {it.status === "pending" && (
        <div className="flex flex-wrap items-center gap-1.5 mt-2">
          <button type="button" title="لأعلى" onClick={() => act({ action: "up", itemId: it.id })} className="p-1.5 rounded-lg border border-[#E4D9C8] hover:bg-[#F2EADB] cursor-pointer"><ArrowUp className="w-3.5 h-3.5" /></button>
          <button type="button" title="لأسفل" onClick={() => act({ action: "down", itemId: it.id })} className="p-1.5 rounded-lg border border-[#E4D9C8] hover:bg-[#F2EADB] cursor-pointer"><ArrowDown className="w-3.5 h-3.5" /></button>
          <button type="button" onClick={() => setPicker({ mode: "swap", item: it })} className="px-2 py-1 rounded-lg border border-[#E4D9C8] hover:bg-[#F2EADB] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"><Repeat className="w-3.5 h-3.5" /> بدّل</button>
          <button type="button" onClick={() => act({ action: "skip", itemId: it.id })} className="px-2 py-1 rounded-lg border border-[#E4D9C8] hover:bg-[#F2EADB] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"><SkipForward className="w-3.5 h-3.5" /> تخطّى</button>
          <select aria-label="انقل ليوم" value="" onChange={(e) => e.target.value && act({ action: "move", itemId: it.id, day: e.target.value })} className="px-1.5 py-1 rounded-lg border border-[#E4D9C8] bg-white text-[11px] font-bold cursor-pointer">
            <option value="">انقل ليوم…</option>
            {studyDaysAfterToday.filter((d) => d.day !== it.day).map((d) => <option key={d.day} value={d.day}>{d.weekday} {shortDate(d.day)}</option>)}
          </select>
        </div>
      )}
      {it.status === "skipped" && (
        <button type="button" onClick={() => act({ action: "restore", itemId: it.id })} className="mt-2 px-2 py-1 rounded-lg border border-[#E4D9C8] hover:bg-[#F2EADB] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /> رجّعه</button>
      )}
    </li>
  );

  if (!childrenList.length) return <p className="text-sm font-bold text-[#5C6370]">أضف طفلاً أولاً من «إدارة الأطفال».</p>;

  return (
    <div className="space-y-5" data-testid="study-plan-tab">
      <div className="flex items-center gap-2 flex-wrap">
        <h2 className="text-xl font-extrabold text-[#1F242B] flex items-center gap-2"><CalendarCheck className="w-6 h-6 text-[#146B5E]" /> جدول المذاكرة</h2>
        <div className="flex items-center gap-2 overflow-x-auto">
          {childrenList.map((ch) => (
            <button key={ch.id} type="button" data-testid={`plan-child-${ch.id}`} onClick={() => setChildId(ch.id)} className={`px-3.5 py-2 rounded-2xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer ${ch.id === childId ? "bg-[#1F242B] text-[#FFFDF9]" : "bg-[#FFFDF9] border border-[#E4D9C8]"}`}>
              <span>{ch.avatar}</span><span>{ch.name}</span>
            </button>
          ))}
        </div>
      </div>

      {isOwner && flag && (
        <section className="tactile-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-2 border-[#9A6B16]/25" data-testid="plan-flag">
          <p className="text-xs sm:text-sm font-bold text-[#1F242B] flex items-center gap-2">
            {flag === "off" ? <EyeOff className="w-4 h-4 text-[#9A6B16]" /> : <Eye className="w-4 h-4 text-[#146B5E]" />}
            {flag === "off"
              ? "الجدول ظاهر لحسابك فقط. الأولاد يشوفونه فقط لو فعّلته لهم."
              : flag === "env"
                ? "مفعّل لكل أولياء الأمور (من إعدادات الخادم STUDY_PLAN_ALL)."
                : "مفعّل لكل أولياء الأمور."}
          </p>
          {flag === "off" && <button type="button" disabled={flagBusy} onClick={() => toggleEveryone(true)} className="tactile-btn tactile-btn-soft min-h-[40px] px-4 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50">فعّله لكل أولياء الأمور</button>}
          {flag === "setting" && <button type="button" disabled={flagBusy} onClick={() => toggleEveryone(false)} className="tactile-btn tactile-btn-soft min-h-[40px] px-4 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50">أعده لحسابي فقط</button>}
        </section>
      )}

      {loading && <p className="text-sm font-bold text-[#5C6370]">جاري التحميل…</p>}
      {msg && <p className="text-sm font-bold text-[#C44A20]" role="alert">{msg}</p>}

      {data && (
        <>
          {!plan || !plan.enabled ? (
            <section className="tactile-card rounded-2xl p-5 space-y-2" data-testid="plan-off">
              <p className="font-extrabold text-[#1F242B]">جدول {data.child.name} غير مفعّل</p>
              <p className="text-sm text-[#5C6370] font-bold">فعّله ثم اضبط المواد والأيام. لن يظهر عند {data.child.name} إلا بعد التفعيل.</p>
            </section>
          ) : (
            <>
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-testid="plan-stats">
                <Stat label="سلسلة الأيام الكاملة" value={String(data.streak)} icon={<Flame className="w-5 h-5 text-[#C44A20]" />} />
                <Stat label="اليوم" value={data.today ? `${data.today.done} / ${data.today.total}` : "—"} icon={<CalendarCheck className="w-5 h-5 text-[#146B5E]" />} />
                <Stat label="هذا الأسبوع" value={data.week ? `${data.week.done} / ${data.week.planned}` : "—"} icon={<CheckCircle2 className="w-5 h-5 text-[#2457A7]" />} />
                <Stat label="دروس متأخرة" value={String(data.overdue.length)} icon={<AlertTriangle className="w-5 h-5 text-[#C44A20]" />} warn={data.overdue.length > 0} />
              </section>

              {!data.visibleToChild && <p className="text-xs font-bold text-[#9A6B16]">ملاحظة: الجدول لن يظهر عند الطفل إلا لو حسابك هو المالك أو فعّلت الميزة للجميع.</p>}

              {data.overdue.length > 0 && (
                <section className="tactile-card rounded-2xl p-4 space-y-2 border-2 border-[#C44A20]/25" data-testid="plan-overdue">
                  <h3 className="font-extrabold text-[#C44A20] flex items-center gap-2"><AlertTriangle className="w-5 h-5" /> دروس متأخرة ({data.overdue.length})</h3>
                  <ul className="grid sm:grid-cols-2 gap-2">{data.overdue.map((it) => <ItemRow key={it.id} it={it} showDay />)}</ul>
                </section>
              )}

              {data.today && (
                <section className="tactile-card rounded-2xl p-4 space-y-2" data-testid="plan-today">
                  <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2"><Sun className="w-5 h-5 text-[#C44A20]" aria-hidden="true" /> خطة اليوم {data.today.isStudyDay ? "" : "(إجازة من الجدول)"}</h3>
                  {data.today.items.length === 0 ? <p className="text-sm font-bold text-[#5C6370]">لا دروس اليوم.</p> : (
                    <ul className="grid sm:grid-cols-2 gap-2">{data.today.items.map((it) => <ItemRow key={it.id} it={it} showDay={it.day !== data.today!.day} />)}</ul>
                  )}
                </section>
              )}

              {data.week && (
                <section className="tactile-card rounded-2xl p-4 space-y-3" data-testid="plan-week">
                  <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2"><CalendarDays className="w-5 h-5 text-[#2457A7]" aria-hidden="true" /> هذا الأسبوع ({shortDate(data.week.from)} – {shortDate(data.week.to)})</h3>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {data.week.days.map((d) => (
                      <div key={d.day} className={`rounded-xl border p-3 space-y-2 ${d.isToday ? "border-[#146B5E] bg-[#F1F9F6]" : "border-[#E4D9C8] bg-[#FFFDF9]"}`} data-testid="plan-week-day">
                        <div className="flex items-center justify-between text-xs font-extrabold">
                          <span>{d.weekday} {shortDate(d.day)}{d.isToday ? " · اليوم" : ""}</span>
                          {!d.isStudyDay && <span className="text-[#5C6370]">إجازة</span>}
                        </div>
                        {d.items.length === 0 ? (d.isStudyDay ? <p className="text-[11px] text-[#5C6370] font-bold">لا دروس</p> : null) : <ul className="space-y-2">{d.items.map((it) => <ItemRow key={it.id} it={it} />)}</ul>}
                        {d.isStudyDay && d.day >= (data.today?.day || "") && (
                          <button type="button" onClick={() => setPicker({ mode: "add", day: d.day })} className="w-full px-2 py-1.5 rounded-lg border border-dashed border-[#C9BBA4] text-[11px] font-bold text-[#5C6370] inline-flex items-center justify-center gap-1 hover:bg-[#F2EADB] cursor-pointer"><Plus className="w-3.5 h-3.5" /> أضف درساً</button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          <SettingsForm key={`${data.child.id}-${plan?.generated_through || "new"}-${plan?.threshold}-${plan?.per_day}`} data={data} onSaved={load} onError={setMsg} />
        </>
      )}

      {picker && data && (
        <LessonPicker
          childId={childId}
          subjects={data.subjects.filter((s) => s.lessons > 0)}
          fixedSubjectId={picker.mode === "swap" ? picker.item.subject.id : undefined}
          title={picker.mode === "swap" ? `بدّل «${picker.item.lesson.name}»` : "أضف درساً لهذا اليوم"}
          onClose={() => setPicker(null)}
          onPick={async (folderId) => {
            const p = picker;
            setPicker(null);
            if (p.mode === "swap") await act({ action: "swap", itemId: p.item.id, folderId });
            else await act({ action: "add", day: p.day, folderId });
          }}
        />
      )}
    </div>
  );
}

function Stat({ label, value, icon, warn }: { label: string; value: string; icon: React.ReactNode; warn?: boolean }) {
  return (
    <div className={`tactile-card rounded-2xl p-4 flex items-center gap-3 ${warn ? "border-2 border-[#C44A20]/30" : ""}`}>
      {icon}
      <div><p dir="ltr" className="text-xl font-extrabold text-[#1F242B] leading-none text-right">{value}</p><p className="text-[11px] font-bold text-[#5C6370] mt-1">{label}</p></div>
    </div>
  );
}

function SettingsForm({ data, onSaved, onError }: { data: PlanData; onSaved: () => void; onError: (m: string) => void }) {
  const plan = data.plan;
  const today = data.today?.day || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });
  const [enabled, setEnabled] = useState(plan ? plan.enabled : true);
  const [subjects, setSubjects] = useState<Record<string, { on: boolean; n: number }>>(() => Object.fromEntries(data.subjects.map((s) => [s.id, { on: s.included, n: s.per_day }])));
  const [perDay, setPerDay] = useState(plan?.per_day ?? 1);
  const [days, setDays] = useState<number[]>(plan?.study_days ?? [6, 0, 1, 2, 3, 4]);
  const [start, setStart] = useState(plan?.start_date ?? today);
  const [threshold, setThreshold] = useState(plan?.threshold ?? 60);
  const [lock, setLock] = useState(plan?.lock_extras ?? false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  async function save() {
    setBusy(true);
    setSaved(false);
    const ids = data.subjects.filter((s) => s.lessons > 0 && subjects[s.id]?.on).map((s) => s.id);
    const perSubject: Record<string, number> = {};
    for (const id of ids) if (subjects[id].n !== perDay) perSubject[id] = subjects[id].n;
    const r = await post("/api/study-plan", { childId: data.child.id, enabled, subjects: ids, per_day: perDay, per_subject: perSubject, study_days: days, start_date: start, threshold, lock_extras: lock }, "PUT");
    setBusy(false);
    if (!r.ok) return onError(r.error || "تعذر الحفظ");
    onError("");
    setSaved(true);
    onSaved();
  }

  const sel = "px-2 py-1.5 rounded-lg border border-[#E4D9C8] bg-white text-xs font-bold shrink-0 max-w-full min-h-[40px]";
  return (
    <details open={!plan} className="tactile-card rounded-2xl p-4 space-y-4" data-testid="plan-settings">
      <summary className="font-extrabold text-[#1F242B] cursor-pointer">إعدادات الجدول</summary>
      <div className="space-y-4 pt-3">
        <label className="flex items-center gap-2 text-sm font-bold cursor-pointer"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> تفعيل الجدول لـ {data.child.name}</label>

        <div>
          <p className="text-xs font-extrabold text-[#5C6370] mb-2">المواد (وعدد الدروس لكل مادة يومياً)</p>
          <div className="grid sm:grid-cols-2 gap-2 min-w-0">
            {data.subjects.map((s) => (
              <label key={s.id} className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 text-xs font-bold min-w-0 ${s.lessons === 0 ? "opacity-50" : ""} border-[#E4D9C8]`}>
                <span className="flex items-center gap-2 min-w-0 flex-1">
                  <input type="checkbox" className="shrink-0" disabled={s.lessons === 0} checked={Boolean(subjects[s.id]?.on) && s.lessons > 0} onChange={(e) => setSubjects({ ...subjects, [s.id]: { ...subjects[s.id], on: e.target.checked } })} />
                  <span className="truncate">{s.name}</span>
                  <span className="text-[#5C6370] shrink-0">({s.lessons} درس)</span>
                </span>
                <select aria-label={`دروس ${s.name} يومياً`} className={sel} value={subjects[s.id]?.n ?? perDay} onChange={(e) => setSubjects({ ...subjects, [s.id]: { ...subjects[s.id], n: Number(e.target.value) } })}>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            ))}
          </div>
          <label className="mt-2 inline-flex items-center gap-2 text-xs font-bold">
            الافتراضي لكل مادة:
            <select className={sel} value={perDay} onChange={(e) => { const v = Number(e.target.value); setSubjects(Object.fromEntries(Object.entries(subjects).map(([k, o]) => [k, { ...o, n: o.n === perDay ? v : o.n }]))); setPerDay(v); }}>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} يومياً</option>)}
            </select>
          </label>
        </div>

        <div>
          <p className="text-xs font-extrabold text-[#5C6370] mb-2">أيام المذاكرة</p>
          <div className="flex flex-wrap gap-2">
            {DAY_NAMES.map((d) => (
              <button key={d.n} type="button" aria-pressed={days.includes(d.n)} onClick={() => setDays(days.includes(d.n) ? days.filter((x) => x !== d.n) : [...days, d.n])} className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${days.includes(d.n) ? "bg-[#146B5E] text-white border-[#146B5E]" : "bg-white border-[#E4D9C8]"}`}>{d.label}</button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <span className="text-xs font-bold flex flex-wrap items-center gap-2 max-w-full">تاريخ البداية <DateField value={start} onChange={setStart} yearFrom={Number(today.slice(0, 4))} yearTo={Number(today.slice(0, 4)) + 2} selectClassName={sel} /></span>
          <label className="text-xs font-bold flex items-center gap-2">نسبة النجاح في أسئلة الدرس
            <select className={sel} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))}>{[40, 50, 60, 70, 80, 90, 100].map((n) => <option key={n} value={n}>{n}%</option>)}</select>
          </label>
        </div>
        <label className="flex items-start gap-2 text-xs font-bold cursor-pointer"><input type="checkbox" className="mt-0.5" checked={lock} onChange={(e) => setLock(e.target.checked)} /><span><Lock className="w-3.5 h-3.5 inline ml-1" />اقفل الألعاب والتحديات حتى يخلّص الطفل خطة اليوم (اختياري، الافتراضي مغلق)</span></label>

        <p className="text-[11px] text-[#5C6370] font-bold leading-relaxed">تغيير المواد أو الأيام أو العدد أو تاريخ البداية يعيد بناء الأيام القادمة فقط (الدروس اليدوية والدروس التي بدأها الطفل تبقى).</p>
        <div className="flex items-center gap-3">
          <button type="button" disabled={busy} onClick={save} className="tactile-btn tactile-btn-primary min-h-[44px] px-6 rounded-xl text-sm font-extrabold cursor-pointer disabled:opacity-50" data-testid="plan-save">{plan ? "حفظ الإعدادات" : "فعّل الجدول"}</button>
          {saved && <span className="text-xs font-bold text-[#146B5E]">تم الحفظ ✓</span>}
        </div>
      </div>
    </details>
  );
}

function LessonPicker({ childId, subjects, fixedSubjectId, title, onClose, onPick }: { childId: string; subjects: SubjectView[]; fixedSubjectId?: string; title: string; onClose: () => void; onPick: (folderId: string) => void }) {
  const [subjectId, setSubjectId] = useState(fixedSubjectId || subjects[0]?.id || "");
  // Lessons are tagged with child+subject: switching either derives
  // back to "loading" during render instead of an effect clearing them.
  const lessonsKey = `${childId}|${subjectId}`;
  const [lessonsState, setLessonsState] = useState<{ key: string; list: LessonOpt[] } | null>(null);
  const lessons = subjectId && lessonsState && lessonsState.key === lessonsKey ? lessonsState.list : null;
  useEffect(() => {
    if (!subjectId) return;
    let active = true;
    fetch(`/api/study-plan/lessons?childId=${encodeURIComponent(childId)}&subjectId=${encodeURIComponent(subjectId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => active && setLessonsState({ key: lessonsKey, list: j?.lessons || [] }))
      .catch(() => active && setLessonsState({ key: lessonsKey, list: [] }));
    return () => {
      active = false;
    };
  }, [childId, subjectId, lessonsKey]);
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-3" role="dialog" aria-modal="true" data-testid="plan-picker">
      <div className="bg-[#FFFDF9] rounded-3xl w-full max-w-lg max-h-[85dvh] flex flex-col shadow-xl">
        <div className="flex items-center justify-between p-4 border-b border-[#E4D9C8]">
          <h3 className="font-extrabold text-sm text-[#1F242B] truncate">{title}</h3>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-[#F2EADB] cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
        </div>
        {!fixedSubjectId && (
          <div className="p-3 border-b border-[#E4D9C8]">
            <select className="w-full px-3 py-2 rounded-xl border border-[#E4D9C8] bg-white text-sm font-bold" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        )}
        <ul className="overflow-y-auto p-3 space-y-1.5">
          {lessons === null && <li className="text-sm font-bold text-[#5C6370] p-2">جاري التحميل…</li>}
          {lessons?.map((l) => {
            const blocked = !l.hasContent || l.planned?.status === "done";
            return (
              <li key={l.id}>
                <button type="button" disabled={blocked} onClick={() => onPick(l.id)} className="w-full text-start rounded-xl border border-[#E4D9C8] px-3 py-2 text-xs font-bold disabled:opacity-45 enabled:hover:bg-[#F2EADB] cursor-pointer disabled:cursor-not-allowed">
                  <span className="block text-[#1F242B]">{l.name}</span>
                  <span className="block text-[#5C6370] text-[11px]">{l.group}{!l.hasContent ? " · بدون محتوى" : l.planned ? ` · ${STATUS_LABEL[l.planned.status] || l.planned.status} (${shortDate(l.planned.day)})` : ""}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
