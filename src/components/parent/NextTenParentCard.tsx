"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bot, CalendarClock, Send, Trash2 } from "lucide-react";
import { PushCard } from "../NextTenCards";
import { WEEKDAYS_AR, type ScheduleBlock } from "@/lib/next-ten-core";

interface ChildRow { id: string; name: string; avatar: string; grade_level: string; schedule: ScheduleBlock[] }
interface Data {
  assistant: Array<{ child: { id: string; name: string }; enabled: boolean;
    log: Array<{ lesson_name: string; question: string; source: string; created_at: string }> }>;
  children: ChildRow[]; pushDevices: number;
}

/**
 * Parent controls for the ten new features: assistant on/off + question log,
 * school/tutor schedule per child, push devices + send reminder, honor board.
 */
export function NextTenParentCard() {
  const [data, setData] = useState<Data | null>(null);
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({ childId: "", weekday: 6, title: "", kind: "school", start: "07:00", end: "13:30" });

  const load = useCallback(() => {
    fetch("/api/parent/next-ten", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      .then((j) => { setData(j); if (j?.children?.[0]) setForm((f) => ({ ...f, childId: f.childId || j.children[0].id })); })
      .catch(() => {});
  }, []);
  useEffect(load, [load]);

  async function post(body: Record<string, unknown>) {
    const res = await fetch("/api/parent/next-ten", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }).catch(() => null);
    const j = await res?.json().catch(() => null);
    if (!res?.ok) { setMsg(j?.error || "حصلت مشكلة"); return false; }
    load(); return true;
  }
  async function sendPush(test: boolean) {
    setMsg("ببعت…");
    const res = await fetch("/api/push/send", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ test }),
    }).catch(() => null);
    const j = await res?.json().catch(() => null);
    if (!res?.ok) { setMsg(j?.error || "مش قادر أبعت"); return; }
    setMsg(test
      ? `إشعار تجريبي: وصل ${j.sent} من ${j.devices} جهاز`
      : j.skipped === "friday" ? "النهارده الجمعة — مفيش تذكير" : `تذكير اليوم اتبعت لـ ${j.sent} جهاز`);
  }

  if (!data) return null;
  return (
    <section className="space-y-4" data-testid="parent-next-ten">
      <h2 className="text-lg font-extrabold">الجديد: مساعد + جدول + إشعارات ✨</h2>
      {msg && <div className="font-extrabold text-[#146B5E]">{msg}</div>}

      <div className="tactile-card rounded-3xl p-5 space-y-4">
        <h3 className="font-extrabold flex items-center gap-2"><Bot className="w-5 h-5 text-[#146B5E]" /> مساعد رفيق الذكي</h3>
        {data.assistant.map((a) => (
          <div key={a.child.id} className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="font-extrabold">{a.child.name}</span>
              <button type="button" onClick={() => void post({ action: "assistant-toggle", childId: a.child.id, enabled: !a.enabled })}
                className={`px-4 py-2 rounded-xl font-extrabold text-sm min-h-[44px] ${a.enabled ? "bg-[#146B5E] text-white" : "bg-[#F2EADB]"}`}>
                {a.enabled ? "شغال ✓ (اقفله)" : "مقفول (شغّله)"}
              </button>
            </div>
            {a.log.length > 0 && (
              <ul className="text-sm font-bold text-[#5C6370] space-y-1">
                {a.log.slice(0, 5).map((l, i) => (
                  <li key={i}>• «{l.question}» — {l.lesson_name}</li>
                ))}
              </ul>
            )}
          </div>
        ))}
        <p className="text-xs font-bold text-[#5C6370]">المساعد بيشرح من محتوى درس الطفل بس، وكل أسئلته باينة هنا.</p>
      </div>

      <div className="tactile-card rounded-3xl p-5 space-y-4">
        <h3 className="font-extrabold flex items-center gap-2"><CalendarClock className="w-5 h-5 text-[#2457A7]" /> جدول المدرسة والدروس</h3>
        {data.children.map((c) => (
          <div key={c.id} className="space-y-1">
            <div className="font-extrabold">{c.avatar} {c.name}</div>
            {c.schedule.length === 0 && <div className="text-sm font-bold text-[#5C6370]">مفيش مواعيد لسه</div>}
            {c.schedule.map((b) => (
              <div key={b.id} className="flex items-center justify-between rounded-2xl bg-[#F2EADB]/60 px-3 py-2 font-bold text-sm">
                <span>{WEEKDAYS_AR[b.weekday]} — {b.title} ({b.kind === "school" ? "مدرسة" : b.kind === "tutor" ? "درس خصوصي" : "موعد"}) <span dir="ltr">{b.start}–{b.end}</span></span>
                <button type="button" aria-label="احذف" onClick={() => void post({ action: "schedule-delete", childId: c.id, id: b.id })}
                  className="p-2 text-red-600 min-h-[44px] min-w-[44px]"><Trash2 className="w-4 h-4" /></button>
              </div>
            ))}
          </div>
        ))}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <select value={form.childId} onChange={(e) => setForm({ ...form, childId: e.target.value })}
            className="rounded-2xl border-2 border-[#E4D9C8] p-3 font-bold bg-white min-h-[48px]">
            {data.children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={form.weekday} onChange={(e) => setForm({ ...form, weekday: Number(e.target.value) })}
            className="rounded-2xl border-2 border-[#E4D9C8] p-3 font-bold bg-white min-h-[48px]">
            {WEEKDAYS_AR.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
          <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}
            className="rounded-2xl border-2 border-[#E4D9C8] p-3 font-bold bg-white min-h-[48px]">
            <option value="school">مدرسة 🏫</option><option value="tutor">درس خصوصي 👨‍🏫</option><option value="other">موعد تاني 📌</option>
          </select>
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="الاسم (مدرسة / درس رياضيات)"
            className="rounded-2xl border-2 border-[#E4D9C8] p-3 font-bold col-span-2 sm:col-span-1" />
          <input type="time" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })}
            className="rounded-2xl border-2 border-[#E4D9C8] p-3 font-bold" />
          <input type="time" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })}
            className="rounded-2xl border-2 border-[#E4D9C8] p-3 font-bold" />
        </div>
        <button type="button" onClick={() => void post({ action: "schedule-add", ...form }).then((ok) => ok && setForm({ ...form, title: "" }))}
          className="tactile-btn tactile-btn-teal px-5 py-2.5 rounded-xl font-extrabold min-h-[44px]">ضيف الموعد</button>
        <p className="text-xs font-bold text-[#5C6370]">المواعيد بتظهر في يوم الطفل، ورفيق بيقترح وقت المذاكرة حواليها. الجمعة إجازة.</p>
      </div>

      <PushCard role="parent" />
      <div className="tactile-card rounded-3xl p-5 space-y-3">
        <div className="font-bold text-sm">أجهزة العيلة المفعّلة للإشعارات: {data.pushDevices}</div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void sendPush(true)}
            className="px-4 py-2.5 rounded-xl font-extrabold border-2 border-[#E4D9C8] bg-white inline-flex items-center gap-2 min-h-[44px]">
            <Send className="w-4 h-4" /> ابعت إشعار تجريبي
          </button>
          <button type="button" onClick={() => void sendPush(false)}
            className="tactile-btn tactile-btn-teal px-4 py-2.5 rounded-xl font-extrabold inline-flex items-center gap-2 min-h-[44px]">
            <Send className="w-4 h-4" /> ابعت تذكير مراجعة اليوم
          </button>
          <Link href="/honor" className="px-4 py-2.5 rounded-xl font-extrabold bg-[#E6A817]/20 inline-flex items-center min-h-[44px]">🏆 لوحة شرف العيلة</Link>
        </div>
        <p className="text-xs font-bold text-[#5C6370]">
          التذكير اليومي التلقائي محتاج مهمة مجدولة على السيرفر تنادي /api/push/send بهيدر x-push-cron-secret (متغير PUSH_CRON_SECRET).
          لحد ما تتظبط، زرار «ابعت تذكير» بيبعت فوراً.
        </p>
      </div>
    </section>
  );
}
