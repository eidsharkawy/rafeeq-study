"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bot, CalendarClock, Send, Check, Sparkles, Trophy, UserRound } from "lucide-react";
import { PushCard } from "../NextTenCards";
import type { ScheduleBlock } from "@/lib/next-ten-core";
import { ScheduleEditor } from "../ScheduleEditor";
import { NewBadge } from "../NewBadge";

interface ChildRow { id: string; name: string; avatar: string; grade_level: string; schedule: ScheduleBlock[]; character?: "boy" | "girl" }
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

  const load = useCallback(() => {
    fetch("/api/parent/next-ten", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      .then((j) => setData(j))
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
      <h2 className="text-lg font-extrabold flex items-center gap-2"><Sparkles className="w-5 h-5 text-[#C44A20]" aria-hidden="true" /> الجديد: مساعد + جدول + إشعارات</h2>
      {msg && <div className="font-extrabold text-[#146B5E]">{msg}</div>}

      <div className="tactile-card rounded-3xl p-5 space-y-4">
        <h3 className="font-extrabold flex items-center gap-2"><Bot className="w-5 h-5 text-[#146B5E]" /> مساعد رفيق الذكي <NewBadge featureId="assistant" /></h3>
        {data.assistant.map((a) => (
          <div key={a.child.id} className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="font-extrabold">{a.child.name}</span>
              <button type="button" onClick={() => void post({ action: "assistant-toggle", childId: a.child.id, enabled: !a.enabled })}
                className={`px-4 py-2 rounded-xl font-extrabold text-sm min-h-[44px] ${a.enabled ? "bg-[#146B5E] text-white" : "bg-[#F2EADB]"}`}>
                {a.enabled ? <span className="inline-flex items-center gap-1.5"><Check className="w-4 h-4" aria-hidden="true" /> شغال (اقفله)</span> : "مقفول (شغّله)"}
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

      <div className="tactile-card rounded-3xl p-5 space-y-3" data-testid="parent-character-picker">
        <h3 className="font-extrabold flex items-center gap-1.5"><UserRound className="w-5 h-5 text-[#146B5E]" aria-hidden="true" /> شخصية رفيق لكل طفل <NewBadge featureId="girl-character" /></h3>
        <p className="text-xs font-bold text-[#5C6370]">الطفل يقدر يختار بنفسه من المتجر، وإنت تقدر تغيّرها هنا. الافتراضي رفيق الولد.</p>
        {data.children.map((c) => (
          <div key={c.id} className="flex items-center justify-between gap-3">
            <span className="font-extrabold">{c.avatar} {c.name}</span>
            <div className="flex gap-2">
              {(["boy", "girl"] as const).map((ch) => (
                <button key={ch} type="button"
                  onClick={() => void post({ action: "character-set", childId: c.id, character: ch })}
                  aria-pressed={(c.character || "boy") === ch}
                  className={`px-4 py-2 rounded-xl font-extrabold text-sm min-h-[44px] inline-flex items-center gap-1.5 ${(c.character || "boy") === ch ? "bg-[#146B5E] text-white" : "bg-[#F2EADB]"}`}>
                  {ch === "girl" ? "رفيقة" : "رفيق"}{(c.character || "boy") === ch && <Check className="w-4 h-4" aria-hidden="true" />}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="tactile-card rounded-3xl p-5 space-y-4">
        <h3 className="font-extrabold flex items-center gap-2"><CalendarClock className="w-5 h-5 text-[#2457A7]" /> جدول المدرسة والدروس <NewBadge featureId="schedule" /></h3>
        <p className="text-xs font-bold text-[#5C6370]">
          الطالب يقدر يعمل جدوله ويعدّله بنفسه من حسابه (صفحة «جدولي»)، وإنت تقدر تشوفه وتعدّله هنا —
          أي تعديل من أي طرف بيظهر عند التاني. المواعيد بتظهر في «يومك النهارده» ورفيق بيقترح وقت المذاكرة حواليها. الجمعة إجازة.
        </p>
        {data.children.map((c) => (
          <ScheduleEditor
            key={c.id}
            mode="parent"
            childId={c.id}
            childName={`${c.avatar} ${c.name}`}
            blocks={c.schedule}
            onChanged={() => load()}
          />
        ))}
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
          <Link href="/honor" className="px-4 py-2.5 rounded-xl font-extrabold bg-[#E6A817]/20 inline-flex items-center gap-2 min-h-[44px]"><Trophy className="w-4 h-4 text-[#9A6B16]" aria-hidden="true" /> لوحة شرف العيلة <NewBadge featureId="honor" /></Link>
        </div>
        <p className="text-xs font-bold text-[#5C6370]">
          التذكير اليومي التلقائي محتاج مهمة مجدولة على السيرفر تنادي /api/push/send بهيدر x-push-cron-secret (متغير PUSH_CRON_SECRET).
          لحد ما تتظبط، زرار «ابعت تذكير» بيبعت فوراً.
        </p>
      </div>
    </section>
  );
}
