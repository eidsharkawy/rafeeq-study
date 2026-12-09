"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AudioLines, GraduationCap, Sparkles } from "lucide-react";
import { NewBadge } from "../NewBadge";

interface VoiceRow {
  child: { id: string; name: string; avatar: string };
  enabled: boolean;
  log: Array<{ mode: string; lesson_name: string; question: string; created_at: string }>;
}
interface TutorRow {
  child: { id: string; name: string; avatar: string };
  plan: { totalMinutes: number; loadNote: string; tasks: Array<{ title: string; minutes: number; reason: string }> };
  override: { minutes: number; focus_subject_id: string; note: string };
  yesterdayAccuracy: number | null;
  subjects: Array<{ id: string; name: string }>;
}
interface Data { voice: VoiceRow[]; tutor: TutorRow[] }

/**
 * Parent controls for the ten «wow» features that need a parent eye:
 * voice-buddy questions + on/off switch, and the mini-tutor daily plan
 * (view + edit minutes / focus subject / note per child).
 */
export function WowParentCard() {
  const [data, setData] = useState<Data | null>(null);
  const [msg, setMsg] = useState("");
  const [drafts, setDrafts] = useState<Record<string, { minutes: string; focus: string; note: string }>>({});

  const load = useCallback(() => {
    fetch("/api/parent/wow", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      .then((j: Data | null) => {
        setData(j);
        if (j) {
          const d: Record<string, { minutes: string; focus: string; note: string }> = {};
          for (const t of j.tutor) d[t.child.id] = {
            minutes: String(t.override.minutes), focus: t.override.focus_subject_id, note: t.override.note,
          };
          setDrafts(d);
        }
      }).catch(() => {});
  }, []);
  useEffect(load, [load]);

  async function post(body: Record<string, unknown>, okMsg: string) {
    const res = await fetch("/api/parent/wow", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }).catch(() => null);
    const j = await res?.json().catch(() => null);
    if (!res?.ok) { setMsg(j?.error || "مش قادر أحفظ"); return; }
    setMsg(okMsg);
    load();
  }

  if (!data) return null;
  return (
    <section className="space-y-4" data-testid="parent-wow">
      <h2 className="text-lg font-extrabold flex items-center gap-2">
        <Sparkles className="w-5 h-5 text-[#C44A20]" aria-hidden="true" />
        جديد: رفيق الصوتي + المدرس المصغر
      </h2>
      {msg && <div className="rounded-2xl bg-[#146B5E]/10 p-3.5 font-extrabold text-[#146B5E]">{msg}</div>}

      <div className="tactile-card rounded-3xl p-5 space-y-4">
        <h3 className="font-extrabold flex flex-wrap items-center gap-2">
          <AudioLines className="w-5 h-5 text-[#146B5E]" aria-hidden="true" />
          رفيق يذاكر معاك بصوتك <NewBadge featureId="voice-buddy" />
        </h3>
        <p className="text-sm font-bold text-[#5C6370]">
          الأسئلة اللي سألها كل طفل بصوته أو كتابة، والرد من محتوى درسه بس. تقدر تقفل الميزة لأي طفل.
        </p>
        {data.voice.map((v) => (
          <div key={v.child.id} className="rounded-2xl border-2 border-[#E4D9C8] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-extrabold">{v.child.avatar} {v.child.name}</span>
              <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${v.enabled ? "bg-[#146B5E]/10 text-[#146B5E]" : "bg-red-50 text-red-700"}`}>
                {v.enabled ? "مفعّلة" : "مقفولة"}
              </span>
              <button type="button"
                onClick={() => void post({ action: "voice-set", childId: v.child.id, enabled: !v.enabled },
                  v.enabled ? `اتقفلت ل${v.child.name}` : `اتفعّلت ل${v.child.name}`)}
                className="ms-auto tactile-btn tactile-btn-soft px-4 py-2 rounded-xl font-extrabold text-sm min-h-[44px]">
                {v.enabled ? "اقفلها" : "فعّلها"}
              </button>
            </div>
            {v.log.length ? (
              <ul className="space-y-1.5">
                {v.log.map((l, i) => (
                  <li key={i} className="rounded-xl bg-[#F2EADB]/60 px-3 py-2 text-sm font-bold">
                    {l.mode === "voice" ? "🎙️" : "⌨️"} {l.question}
                    <span className="block text-[11px] text-[#5C6370]">
                      {l.lesson_name} • {new Date(l.created_at).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-sm font-bold text-[#5C6370]">لسه ما سألش رفيق الصوتي</div>
            )}
          </div>
        ))}
      </div>

      <div className="tactile-card rounded-3xl p-5 space-y-4">
        <h3 className="font-extrabold flex flex-wrap items-center gap-2">
          <GraduationCap className="w-5 h-5 text-[#B85C38]" aria-hidden="true" />
          المدرس الخصوصي المصغر <NewBadge featureId="mini-tutor" />
        </h3>
        <p className="text-sm font-bold text-[#5C6370]">
          خطة كل طفل النهارده بتتظبط لوحدها حسب أداء امبارح. تقدر تعدّل الوقت ومادة التركيز وتسيب ملحوظة.
        </p>
        {data.tutor.map((t) => {
          const draft = drafts[t.child.id] || { minutes: "30", focus: "", note: "" };
          return (
            <div key={t.child.id} className="rounded-2xl border-2 border-[#E4D9C8] p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold">{t.child.avatar} {t.child.name}</span>
                <span className="text-xs font-extrabold text-[#5C6370]">
                  خطة النهارده {t.plan.totalMinutes} دقيقة
                  {t.yesterdayAccuracy !== null ? ` • دقة امبارح ${t.yesterdayAccuracy}%` : ""}
                </span>
              </div>
              <p className="text-sm font-bold">{t.plan.loadNote}</p>
              <ul className="space-y-1.5">
                {t.plan.tasks.map((task, i) => (
                  <li key={i} className="rounded-xl bg-[#F2EADB]/60 px-3 py-2 text-sm font-bold flex justify-between gap-2">
                    <span>{task.title}<span className="block text-[11px] text-[#5C6370]">{task.reason}</span></span>
                    <span className="font-extrabold text-[#B85C38] shrink-0">{task.minutes} د</span>
                  </li>
                ))}
                {!t.plan.tasks.length && <li className="text-sm font-bold text-[#5C6370]">الجمعة إجازة 🌴</li>}
              </ul>
              <div className="grid sm:grid-cols-3 gap-2">
                <label className="text-xs font-extrabold">الوقت اليومي (دقيقة)
                  <input type="number" min={10} max={90} value={draft.minutes}
                    onChange={(e) => setDrafts((d) => ({ ...d, [t.child.id]: { ...draft, minutes: e.target.value } }))}
                    className="mt-1 w-full rounded-xl border-2 border-[#E4D9C8] p-2.5 font-bold min-h-[44px]" />
                </label>
                <label className="text-xs font-extrabold">مادة التركيز
                  <select value={draft.focus}
                    onChange={(e) => setDrafts((d) => ({ ...d, [t.child.id]: { ...draft, focus: e.target.value } }))}
                    className="mt-1 w-full rounded-xl border-2 border-[#E4D9C8] p-2.5 font-bold bg-white min-h-[44px]">
                    <option value="">تلقائي (الأضعف)</option>
                    {t.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </label>
                <label className="text-xs font-extrabold">ملحوظة للطفل
                  <input value={draft.note} maxLength={200} placeholder="مثال: ركّز على الكسور النهارده"
                    onChange={(e) => setDrafts((d) => ({ ...d, [t.child.id]: { ...draft, note: e.target.value } }))}
                    className="mt-1 w-full rounded-xl border-2 border-[#E4D9C8] p-2.5 font-bold min-h-[44px]" />
                </label>
              </div>
              <button type="button"
                onClick={() => void post({
                  action: "tutor-set", childId: t.child.id, minutes: Number(draft.minutes),
                  focusSubjectId: draft.focus, note: draft.note,
                }, `خطة ${t.child.name} اتعدلت ✅`)}
                className="tactile-btn tactile-btn-teal px-5 py-2.5 rounded-xl font-extrabold min-h-[44px]">
                احفظ تعديل خطة {t.child.name}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
