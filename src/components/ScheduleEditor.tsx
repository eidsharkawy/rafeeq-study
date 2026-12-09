"use client";

import React, { useState } from "react";
import { CalendarClock, Pencil, Plus, Trash2, X, Check, Pin, School, Users } from "lucide-react";
import { WEEKDAYS_AR, type ScheduleBlock } from "@/lib/next-ten-core";

const KINDS = [
  { id: "school", label: "مدرسة", Icon: School, cls: "text-[#2457A7]" },
  { id: "tutor", label: "درس", Icon: Users, cls: "text-[#146B5E]" },
  { id: "other", label: "موعد تاني", Icon: Pin, cls: "text-[#C44A20]" },
] as const;
const TITLE_PRESETS = ["مدرسة", "درس رياضيات", "درس إنجليزي", "درس عربي", "درس علوم", "تحفيظ قرآن", "تمرين"];
// Study week order: Saturday → Thursday, Friday is rest.
const DAY_ORDER = [6, 0, 1, 2, 3, 4, 5];

interface FormState {
  id: string | null;
  weekday: number;
  kind: string;
  title: string;
  start: string;
  end: string;
}
const EMPTY_FORM: FormState = { id: null, weekday: 6, kind: "school", title: "", start: "07:00", end: "13:30" };

/**
 * Kid-friendly school/tutor schedule editor, shared by the student's
 * own /schedule page and the parent dashboard — both write to the same
 * child_schedule rows, so an edit from either side appears for the
 * other. `mode` only changes which API is called (the server scopes
 * the child: student = themselves, parent = their own children).
 */
export function ScheduleEditor({
  mode,
  childId,
  childName,
  blocks,
  onChanged,
}: {
  mode: "child" | "parent";
  /** parent mode only: which of the parent's children */
  childId?: string;
  childName?: string;
  blocks: ScheduleBlock[];
  onChanged: (blocks: ScheduleBlock[]) => void;
}) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(action: "add" | "update" | "delete", payload: Record<string, unknown>) {
    setBusy(true);
    setMsg("");
    const url = mode === "child" ? "/api/learn/schedule" : "/api/parent/next-ten";
    const body =
      mode === "child"
        ? { action, ...payload }
        : { action: `schedule-${action}`, childId, ...payload };
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    const j = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      setMsg(j?.error || "حصلت مشكلة، جرّب تاني");
      return false;
    }
    // Child API returns todaySchedule (all), parent API returns schedule.
    onChanged((j.all || j.schedule || []) as ScheduleBlock[]);
    return true;
  }

  async function save() {
    const ok = await submit(form.id ? "update" : "add", {
      id: form.id || undefined,
      weekday: form.weekday,
      kind: form.kind,
      title: form.title.trim() || KINDS.find((k) => k.id === form.kind)?.label || "موعد",
      start: form.start,
      end: form.end,
    });
    if (ok) {
      setMsg(form.id ? "اتعدّل الموعد ✅" : "اتضاف الموعد ✅");
      setForm(EMPTY_FORM);
      setOpen(false);
    }
  }

  function edit(b: ScheduleBlock) {
    setForm({ id: b.id, weekday: b.weekday, kind: b.kind, title: b.title, start: b.start, end: b.end });
    setOpen(true);
    setMsg("");
  }

  const inputCls =
    "w-full rounded-2xl border-2 border-[#E4D9C8] bg-white p-3 font-bold text-[#1F242B] min-h-[48px]";

  return (
    <div className="space-y-3" data-testid={`schedule-editor-${mode}`}>
      {childName && <div className="font-extrabold text-[#1F242B]">{childName}</div>}
      {msg && <div className="text-sm font-extrabold text-[#146B5E]">{msg}</div>}

      {blocks.length === 0 && !open && (
        <div className="rounded-2xl bg-[#F2EADB]/60 px-3 py-3 text-sm font-bold text-[#5C6370]">
          لسه مفيش مواعيد في الجدول. ضيف مواعيد المدرسة والدروس ورفيق هيقترح أنسب وقت للمذاكرة حواليها ⭐
        </div>
      )}

      {DAY_ORDER.map((day) => {
        const dayBlocks = blocks.filter((b) => b.weekday === day);
        if (!dayBlocks.length) return null;
        return (
          <div key={day} className="space-y-1">
            <div className="text-sm font-extrabold text-[#2457A7]">
              {WEEKDAYS_AR[day]}{day === 5 ? " — إجازة 🌴" : ""}
            </div>
            {dayBlocks.map((b) => (
              <div
                key={b.id}
                className="flex items-center gap-2 rounded-2xl bg-[#2457A7]/8 px-3 py-2 font-bold text-sm text-[#1F242B]"
              >
                {(() => { const kind = KINDS.find((k) => k.id === b.kind) || KINDS[2]; return <span className={`w-9 h-9 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] flex items-center justify-center shrink-0 ${kind.cls}`}><kind.Icon className="w-4 h-4" aria-hidden="true" /></span>; })()}
                <span className="flex-1 min-w-0 truncate">{b.title}</span>
                <span dir="ltr" className="shrink-0">{b.start}–{b.end}</span>
                <button
                  type="button"
                  aria-label={`عدّل ${b.title}`}
                  onClick={() => edit(b)}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#2457A7] hover:bg-white cursor-pointer"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label={`امسح ${b.title}`}
                  disabled={busy}
                  onClick={() => void submit("delete", { id: b.id }).then((ok) => ok && setMsg("اتمسح الموعد"))}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-red-600 hover:bg-white cursor-pointer disabled:opacity-40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        );
      })}

      {!open ? (
        <button
          type="button"
          onClick={() => {
            setForm(EMPTY_FORM);
            setOpen(true);
          }}
          className="tactile-btn tactile-btn-teal inline-flex min-h-[48px] items-center gap-2 rounded-xl px-5 py-2.5 font-extrabold cursor-pointer"
        >
          <Plus className="h-5 w-5" /> ضيف موعد جديد
        </button>
      ) : (
        <div className="space-y-3 rounded-3xl border-2 border-dashed border-[#E4D9C8] bg-[#FAF6EE] p-4">
          <div className="flex items-center justify-between">
            <div className="font-extrabold text-[#1F242B] flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-[#2457A7]" />
              {form.id ? "عدّل الموعد" : "موعد جديد"}
            </div>
            <button
              type="button"
              aria-label="إلغاء"
              onClick={() => setOpen(false)}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#5C6370] hover:bg-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div>
            <div className="mb-1 text-sm font-extrabold text-[#5C6370]">إيه الموعد ده؟</div>
            <div className="grid grid-cols-3 gap-2">
              {KINDS.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  aria-pressed={form.kind === k.id}
                  onClick={() =>
                    setForm({
                      ...form,
                      kind: k.id,
                      title: form.title || (k.id === "school" ? "مدرسة" : ""),
                      start: k.id === "school" ? "07:00" : "16:00",
                      end: k.id === "school" ? "13:30" : "17:00",
                    })
                  }
                  className={`min-h-[52px] rounded-2xl border-2 font-extrabold cursor-pointer inline-flex items-center justify-center gap-2 ${
                    form.kind === k.id
                      ? "border-[#146B5E] bg-[#146B5E]/10 text-[#146B5E]"
                      : "border-[#E4D9C8] bg-white text-[#1F242B]"
                  }`}
                >
                  <k.Icon className={`w-5 h-5 shrink-0 ${k.cls}`} aria-hidden="true" /> {k.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 text-sm font-extrabold text-[#5C6370]">اسمه إيه؟</div>
            <input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="مثال: درس رياضيات"
              maxLength={80}
              className={inputCls}
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {TITLE_PRESETS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setForm({ ...form, title: t })}
                  className="min-h-[36px] rounded-full bg-white border border-[#E4D9C8] px-3 text-xs font-extrabold text-[#5C6370] cursor-pointer"
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 text-sm font-extrabold text-[#5C6370]">يوم إيه؟</div>
            <div className="flex flex-wrap gap-1.5">
              {DAY_ORDER.map((day) => (
                <button
                  key={day}
                  type="button"
                  aria-pressed={form.weekday === day}
                  onClick={() => setForm({ ...form, weekday: day })}
                  className={`min-h-[44px] rounded-full border-2 px-3.5 font-extrabold cursor-pointer ${
                    form.weekday === day
                      ? "border-[#2457A7] bg-[#2457A7] text-white"
                      : "border-[#E4D9C8] bg-white text-[#1F242B]"
                  }`}
                >
                  {WEEKDAYS_AR[day]}
                </button>
              ))}
            </div>
            {form.weekday === 5 && (
              <p className="mt-1 text-xs font-bold text-[#146B5E]">الجمعة إجازة 🌴 — الموعد هيتسجل بس رفيق مش هيقترح مذاكرة يومها.</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-sm font-extrabold text-[#5C6370]">بيبدأ الساعة</span>
              <input
                type="time"
                value={form.start}
                onChange={(e) => setForm({ ...form, start: e.target.value })}
                className={inputCls}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-extrabold text-[#5C6370]">بيخلص الساعة</span>
              <input
                type="time"
                value={form.end}
                onChange={(e) => setForm({ ...form, end: e.target.value })}
                className={inputCls}
              />
            </label>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void save()}
            className="tactile-btn tactile-btn-teal min-h-[52px] w-full rounded-xl px-5 py-3 text-lg font-extrabold cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2"
          >
            <Check className="w-5 h-5" aria-hidden="true" /> {form.id ? "احفظ التعديل" : "ضيفه لجدولي"}
          </button>
        </div>
      )}
    </div>
  );
}
