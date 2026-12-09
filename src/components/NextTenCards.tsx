"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, BellOff, CalendarClock, ChevronLeft } from "lucide-react";
import { useApp } from "./AppProvider";
import { urlBase64ToUint8Array } from "@/lib/next-ten-core";

const LINKS = [
  { href: "/assistant", emoji: "🤖", title: "مساعد رفيق الذكي", sub: "مش فاهم دي؟ اشرحها خطوة خطوة" },
  { href: "/pronunciation", emoji: "🎙️", title: "تقييم النطق", sub: "انطق كلماتك وخد تقييم" },
  { href: "/math-steps", emoji: "🧮", title: "رياضيات خطوة خطوة", sub: "مسألة نص أو صورة" },
  { href: "/store", emoji: "🛍️", title: "متجر رفيق", sub: "عملات وإكسسوارات وألوان" },
  { href: "/season", emoji: "🏆", title: "بطولة الشهر", sub: "مهام وشارة موسمية" },
  { href: "/duel", emoji: "⚔️", title: "تحدي أخ مباشر", sub: "غرفة وكود ونتيجة فورية" },
  { href: "/journey", emoji: "🗺️", title: "خريطة رحلة التعلم", sub: "وحداتك محطات على الخريطة" },
  { href: "/honor", emoji: "🌟", title: "لوحة شرف العيلة", sub: "إنجازات الأسبوع" },
  { href: "/schedule", emoji: "🗓️", title: "جدولي", sub: "مواعيد مدرستك ودروسك بنفسك" },
];

/** Grid linking the ten new features from «النهارده». */
export function NextTenHubCard() {
  return (
    <section className="tactile-card rounded-3xl p-4 space-y-3" data-testid="home-next-ten-hub">
      <h2 className="font-extrabold text-[#1F242B]">جديد في رفيق ✨</h2>
      <div className="grid grid-cols-2 gap-2">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href}
            className="rounded-2xl bg-[#F2EADB]/60 hover:bg-[#F2EADB] p-3 flex items-center gap-2 min-h-[56px]">
            <span className="text-2xl">{l.emoji}</span>
            <span className="min-w-0">
              <span className="block font-extrabold text-sm text-[#1F242B] truncate">{l.title}</span>
              <span className="block text-[11px] font-bold text-[#5C6370] truncate">{l.sub}</span>
            </span>
            <ChevronLeft className="w-4 h-4 shrink-0 text-[#5C6370] mr-auto" />
          </Link>
        ))}
      </div>
    </section>
  );
}

interface TodaySchedule {
  weekday: number; isFriday: boolean;
  today: Array<{ id: string; title: string; kind: string; start: string; end: string }>;
  windows: Array<{ start: string; end: string }>;
}
const KIND_LABEL: Record<string, string> = { school: "🏫 مدرسة", tutor: "👨‍🏫 درس", other: "📌 موعد" };

/** Today's school/tutor blocks + suggested study windows around them. */
export function ScheduleTodayCard() {
  const { activeChild } = useApp();
  const [data, setData] = useState<TodaySchedule | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/learn/schedule", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && setData(j))
      .catch(() => alive && setData(null));
    return () => { alive = false; };
  }, [activeChild?.id]);
  if (!data) return null;
  return (
    <section className="tactile-card rounded-3xl p-4 space-y-2" data-testid="home-schedule-card">
      <h2 className="font-extrabold text-[#1F242B] flex items-center gap-2">
        <CalendarClock className="w-5 h-5 text-[#2457A7]" /> يومك النهارده
      </h2>
      {data.isFriday ? (
        <div className="font-bold text-[#146B5E]">الجمعة إجازة 🌴 مفيش مذاكرة النهارده</div>
      ) : !data.today.length && !data.windows.length ? (
        <div className="text-sm font-bold text-[#5C6370]">
          لسه ما عملتش جدولك — ضيف مواعيد مدرستك ودروسك بنفسك ورفيق هيقترح وقت المذاكرة حواليها ⭐
        </div>
      ) : (
        <>
          {data.today.map((b) => (
            <div key={b.id} className="flex justify-between rounded-2xl bg-[#2457A7]/8 px-3 py-2 font-bold text-sm">
              <span>{KIND_LABEL[b.kind] || b.kind} — {b.title}</span>
              <span dir="ltr">{b.start}–{b.end}</span>
            </div>
          ))}
          {data.windows.length > 0 && (
            <div className="text-sm font-bold text-[#146B5E]">
              أنسب وقت مذاكرة حواليك: {data.windows.map((w) => `${w.start}–${w.end}`).join(" أو ")}
            </div>
          )}
        </>
      )}
      <Link href="/schedule"
        className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-[#2457A7]/10 px-4 py-2 text-sm font-extrabold text-[#2457A7]">
        🗓️ عدّل جدولك بنفسك
      </Link>
    </section>
  );
}

/** Real Web Push subscribe/unsubscribe for this device (child or parent role). */
export function PushCard({ role = "child" }: { role?: "child" | "parent" }) {
  const { activeChild } = useApp();
  const [state, setState] = useState<"loading" | "unsupported" | "off" | "on" | "denied">("loading");
  const [devices, setDevices] = useState(0);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        if (alive) setState("unsupported"); return;
      }
      if (Notification.permission === "denied") { if (alive) setState("denied"); return; }
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        const res = await fetch("/api/push", { cache: "no-store" }).catch(() => null);
        const j = res?.ok ? await res.json() : null;
        if (!alive) return;
        setDevices(j?.devices || 0);
        setState(sub ? "on" : "off");
      } catch { if (alive) setState("unsupported"); }
    })();
    return () => { alive = false; };
  }, [activeChild?.id]);

  async function enable() {
    setMsg("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const res = await fetch("/api/push", { cache: "no-store" });
      const { publicKey } = await res.json();
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });
      const save = await fetch("/api/push", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON(), role }),
      });
      const j = await save.json().catch(() => null);
      if (!save.ok) throw new Error(j?.error || "save failed");
      setDevices(j.devices || 1); setState("on");
      setMsg("الإشعارات اشتغلت على الجهاز ده ✅");
    } catch (e) {
      setMsg(`مش قادر أشغّل الإشعارات: ${e instanceof Error ? e.message : "خطأ"}`);
    }
  }
  async function disable() {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push", {
          method: "DELETE", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => {});
        await sub.unsubscribe();
      }
      setState("off"); setMsg("الإشعارات اتقفلت على الجهاز ده");
    } catch { setMsg("حصلت مشكلة وإحنا بنقفل الإشعارات"); }
  }

  return (
    <section className="tactile-card rounded-3xl p-4 space-y-2" data-testid="push-card">
      <h2 className="font-extrabold text-[#1F242B] flex items-center gap-2">
        <Bell className="w-5 h-5 text-[#E05A2B]" /> إشعارات الجوال 🔔
      </h2>
      <p className="text-xs font-bold text-[#5C6370]">
        تذكير بمراجعة اليوم وتنبيه لولي الأمر، حتى والبرنامج مقفول.
        {devices > 0 ? ` أجهزة مفعّلة للعيلة: ${devices}.` : ""}
      </p>
      {state === "unsupported" && (
        <div className="text-sm font-bold text-[#8A4B00]">
          المتصفح/الجهاز ده مش بيدعم إشعارات Push. على آيفون: ضيف رفيق للشاشة الرئيسية الأول (مشاركة ← إضافة للشاشة الرئيسية) وبعدين فعّل من هناك.
        </div>
      )}
      {state === "denied" && (
        <div className="text-sm font-bold text-[#8A4B00]">الإشعارات مرفوضة من إعدادات المتصفح — فعّلها من إعدادات الموقع وبعدين ارجع.</div>
      )}
      {state === "off" && (
        <button type="button" onClick={enable} className="tactile-btn tactile-btn-teal px-5 py-2.5 rounded-xl font-extrabold inline-flex items-center gap-2 min-h-[44px]">
          <Bell className="w-4 h-4" /> فعّل إشعارات الجهاز ده
        </button>
      )}
      {state === "on" && (
        <button type="button" onClick={disable} className="px-5 py-2.5 rounded-xl font-extrabold border-2 border-[#E4D9C8] bg-white inline-flex items-center gap-2 min-h-[44px]">
          <BellOff className="w-4 h-4" /> إشعارات الجهاز ده شغالة — اقفلها
        </button>
      )}
      {msg && <div className="text-sm font-extrabold text-[#146B5E]">{msg}</div>}
    </section>
  );
}
