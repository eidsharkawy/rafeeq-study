"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AudioLines, Bell, BellOff, BookOpen, Brain, LibraryBig, CalendarClock, ChevronLeft, Bot, Calculator, ClipboardList, Compass, FlaskConical, Gamepad2, Gem, Landmark, Map as MapIcon, Medal, Megaphone, Mic, Pin, School, ShoppingBag, Swords, Trophy, Users, Wrench } from "lucide-react";
import { useApp } from "./AppProvider";
import { urlBase64ToUint8Array } from "@/lib/next-ten-core";
import { NewBadge } from "./NewBadge";

const STUDY_TOOL_LINKS = [
  { href: "/assistant", Icon: Bot, cls: "bg-[#146B5E]/12 text-[#146B5E]", title: "مساعد رفيق الذكي", sub: "مش فاهم دي؟ اشرحها خطوة خطوة" },
  { href: "/pronunciation", Icon: Mic, cls: "bg-[#C44A20]/12 text-[#C44A20]", title: "تقييم النطق", sub: "انطق كلماتك وخد تقييم" },
  { href: "/math-steps", Icon: Calculator, cls: "bg-[#2457A7]/10 text-[#2457A7]", title: "رياضيات خطوة خطوة", sub: "مسألة نص أو صورة" },
  { href: "/arabic-reading", Icon: BookOpen, cls: "bg-[#B85C38]/12 text-[#B85C38]", title: "قراءة جهرية بالعربي", sub: "اقرأ فقرة من درسك بصوتك" },
  { href: "/voice-buddy", Icon: AudioLines, cls: "bg-[#146B5E]/12 text-[#146B5E]", title: "رفيق يذاكر معاك بصوتك", sub: "اسأل بصوتك ورفيق يرد بصوته" },
  { href: "/exam-simulator", Icon: ClipboardList, cls: "bg-[#7A4FB5]/12 text-[#7A4FB5]", title: "امتحان محاكي كامل بالوقت", sub: "ورقة كاملة وشهادة" },
  { href: "/virtual-lab", Icon: FlaskConical, cls: "bg-[#146B5E]/12 text-[#146B5E]", title: "معمل تجارب افتراضي", sub: "بركان وكهربا ونبتة" },
  { href: "/smart-bank", Icon: Landmark, cls: "bg-[#2457A7]/10 text-[#2457A7]", title: "بنك أسئلة ذكي من أخطائك", sub: "شبه اللي غلطت فيها لحد الإتقان" },
  { href: "/stories", Icon: LibraryBig, cls: "bg-[#146B5E]/12 text-[#146B5E]", title: "مكتبة القصص", sub: "قصص عربي وإنجليزي بأسئلة فهم" },
  { href: "/challenge-plus", Icon: Brain, cls: "bg-[#C44A20]/12 text-[#C44A20]", title: "أسئلة تحدي للأذكياء", sub: "مستوى أصعب بعد الإتقان" },
];

const PROGRESS_LINKS = [
  { href: "/games", Icon: Gamepad2, cls: "bg-[#C44A20]/12 text-[#C44A20]", title: "صالة الألعاب والشخصيات", sub: "ألعاب إنجليزية واختيار الشخصيات" },
  { href: "/store", Icon: ShoppingBag, cls: "bg-[#9A6B16]/12 text-[#9A6B16]", title: "متجر رفيق", sub: "عملات وإكسسوارات وألوان" },
  { href: "/season", Icon: Trophy, cls: "bg-[#9A6B16]/12 text-[#9A6B16]", title: "بطولة الشهر", sub: "مهام وشارة موسمية" },
  { href: "/journey", Icon: MapIcon, cls: "bg-[#146B5E]/12 text-[#146B5E]", title: "خريطة رحلة التعلم", sub: "وحداتك محطات على الخريطة" },
  { href: "/honor", Icon: Medal, cls: "bg-[#C44A20]/12 text-[#C44A20]", title: "لوحة شرف العيلة", sub: "إنجازات الأسبوع" },
  { href: "/duel", Icon: Swords, cls: "bg-[#7A4FB5]/12 text-[#7A4FB5]", title: "تحدي أخ مباشر", sub: "غرفة وكود ونتيجة فورية" },
  { href: "/adventure", Icon: Compass, cls: "bg-[#C44A20]/12 text-[#C44A20]", title: "مغامرة رفيق", sub: "قصة إنت بطلها" },
  { href: "/family-live", Icon: Users, cls: "bg-[#7A4FB5]/12 text-[#7A4FB5]", title: "تحدي العيلة المباشر", sub: "بابا وماما والأولاد" },
  { href: "/treasure-map", Icon: Gem, cls: "bg-[#146B5E]/12 text-[#146B5E]", title: "خريطة كنز المراجعة", sub: "كل وحدة جزيرة ومفاتيح" },
  { href: "/honor-voice", Icon: Megaphone, cls: "bg-[#E6A817]/15 text-[#9A6B16]", title: "لوحة شرف صوتية للعيلة", sub: "رفيق المذيع يعلن إنجازاتكم" },
];

function FeatureTile({ link, className = "" }: { link: (typeof STUDY_TOOL_LINKS)[number]; className?: string }) {
  return (
    <Link
      href={link.href}
      data-testid={`feature-link-${link.href.slice(1)}`}
      className={`rounded-2xl bg-[#F2EADB]/60 hover:bg-[#F2EADB] p-3 flex flex-col items-center justify-center gap-1 text-center min-h-[76px] sm:min-h-[92px] ${className}`}
    >
      <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${link.cls}`}>
        <link.Icon className="w-5 h-5" aria-hidden="true" />
      </span>
      <span className="flex flex-wrap items-center justify-center gap-1 font-extrabold text-[13px] sm:text-sm leading-snug text-[#1F242B]">
        {link.title}
        <NewBadge featureId={link.href.slice(1)} />
      </span>
      <span className="hidden sm:block text-[11px] font-bold leading-snug text-[#5C6370]">{link.sub}</span>
    </Link>
  );
}

/** Study tools, compact at the top of «موادي» above the subject cards. */
export function StudyToolsCard() {
  return (
    <section className="tactile-card rounded-3xl p-3.5 sm:p-4 space-y-2.5 mb-4" data-testid="subjects-study-tools">
      <h2 className="font-extrabold text-[#1F242B] text-sm sm:text-base flex items-center gap-2">
        <Wrench className="w-5 h-5 text-[#2457A7]" aria-hidden="true" /> أدوات مذاكرة
      </h2>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {STUDY_TOOL_LINKS.map((l) => (
          <FeatureTile key={l.href} link={l} />
        ))}
      </div>
    </section>
  );
}

/** Store / season / journey / honor / duel, compact at the top of «تقدمي». */
export function ProgressFeaturesCard() {
  return (
    <section className="tactile-card rounded-3xl p-3.5 sm:p-4 space-y-2.5 mb-4" data-testid="progress-features">
      <h2 className="font-extrabold text-[#1F242B] text-sm sm:text-base flex items-center gap-2">
        <Trophy className="w-5 h-5 text-[#9A6B16]" aria-hidden="true" /> رحلتك وبطولاتك
      </h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {PROGRESS_LINKS.map((l, i) => (
          <FeatureTile
            key={l.href}
            link={l}
            className={i === PROGRESS_LINKS.length - 1 ? "col-span-2 sm:col-span-1" : ""}
          />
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
const KIND_META: Record<string, { label: string; Icon: typeof School }> = {
  school: { label: "مدرسة", Icon: School },
  tutor: { label: "درس", Icon: Users },
  other: { label: "موعد", Icon: Pin },
};

function toMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/**
 * «جدولي» on «النهارده», compact: a one-line strip link when there is no
 * appointment today, a small card with today's blocks (next one highlighted)
 * when there is. Editing itself lives on /schedule.
 */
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

  const strip = (label: string, sub: string) => (
    <Link
      href="/schedule"
      data-testid="home-schedule-strip"
      className="tactile-card tactile-card-interactive rounded-3xl px-4 py-3 flex items-center gap-2.5 min-h-[52px]"
    >
      <CalendarClock className="w-5 h-5 shrink-0 text-[#2457A7]" />
      <span className="flex-1 min-w-0">
        <span className="flex flex-wrap items-center gap-1.5 font-extrabold text-sm text-[#1F242B]">
          <span className="min-w-0 leading-snug">{label}</span>
          <NewBadge featureId="schedule" />
        </span>
        <span className="block text-xs font-bold text-[#5C6370] leading-relaxed">{sub}</span>
      </span>
      <ChevronLeft className="w-4 h-4 shrink-0 text-[#5C6370]" />
    </Link>
  );

  if (!data) return strip("جدولي", "مواعيد مدرستك ودروسك بنفسك");
  if (data.isFriday) return strip("الجمعة إجازة 🌴 مفيش مذاكرة النهارده", "جدولي — مواعيد مدرستك ودروسك");
  if (!data.today.length && !data.windows.length) {
    return strip("جدولي — لسه ما عملتش جدولك", "ضيف مواعيد مدرستك ودروسك ورفيق هيقترح وقت المذاكرة حواليها ⭐");
  }

  const blocks = [...data.today].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const next = blocks.find((b) => toMinutes(b.end) > nowMinutes);

  return (
    <section className="tactile-card rounded-3xl p-3.5 sm:p-4 space-y-2" data-testid="home-schedule-card">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-extrabold text-sm sm:text-base text-[#1F242B] flex items-center gap-2">
          <CalendarClock className="w-5 h-5 text-[#2457A7]" /> يومك النهارده
        </h2>
        <Link
          href="/schedule"
          className="inline-flex min-h-[36px] items-center gap-1 text-xs sm:text-sm font-extrabold text-[#2457A7] hover:underline shrink-0"
        >
          عدّل جدولك <NewBadge featureId="schedule" /> <ChevronLeft className="w-4 h-4" />
        </Link>
      </div>
      {blocks.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {blocks.map((b) => {
            const isNext = next?.id === b.id;
            return (
              <span
                key={b.id}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${
                  isNext ? "bg-[#2457A7]/12 text-[#1F242B] ring-1 ring-[#2457A7]/40" : "bg-[#F2EADB]/70 text-[#5C6370]"
                }`}
              >
                {isNext && <span className="font-extrabold text-[#2457A7]">اللي جاي:</span>}
                <span className="inline-flex items-center gap-1">
                  {(() => { const KindIcon = KIND_META[b.kind]?.Icon; return KindIcon ? <KindIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> : null; })()}
                  {KIND_META[b.kind]?.label || b.kind} — {b.title}
                </span>
                <span dir="ltr" className="font-extrabold">
                  {b.start}–{b.end}
                </span>
              </span>
            );
          })}
        </div>
      )}
      {data.windows.length > 0 && (
        <div className="text-xs sm:text-sm font-bold text-[#146B5E]">
          أنسب وقت مذاكرة حواليك: {data.windows.map((w) => `${w.start}–${w.end}`).join(" أو ")}
        </div>
      )}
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
        <Bell className="w-5 h-5 text-[#C44A20]" /> إشعارات الجوال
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
