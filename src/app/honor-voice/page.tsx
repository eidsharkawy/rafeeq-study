"use client";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Award, CalendarCheck, CheckCircle2, Flame, Megaphone, Printer, Share2, Sparkles, Target, TrendingUp, Volume2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { ChildAvatarBadge } from "@/components/ChildAvatarBadge";
import { WowHeader, wowGet } from "@/components/WowShared";
import { honorHighlightKind, type HonorHighlightKind } from "@/lib/next-ten-core";

const HIGHLIGHT_META: Record<HonorHighlightKind, { Icon: typeof Award; cls: string }> = {
  answered: { Icon: CheckCircle2, cls: "bg-[#146B5E]/12 text-[#146B5E]" },
  accuracy: { Icon: Target, cls: "bg-[#C44A20]/12 text-[#C44A20]" },
  growth: { Icon: TrendingUp, cls: "bg-[#146B5E]/12 text-[#146B5E]" },
  days: { Icon: CalendarCheck, cls: "bg-[#2457A7]/12 text-[#2457A7]" },
  badges: { Icon: Award, cls: "bg-[#E6A817]/18 text-[#9A6B16]" },
  streak: { Icon: Flame, cls: "bg-[#C44A20]/12 text-[#C44A20]" },
  fresh: { Icon: Sparkles, cls: "bg-[#E6A817]/18 text-[#9A6B16]" },
};

interface Board {
  weekFrom: string; weekTo: string; script: string;
  children: Array<{
    child: { id: string; name: string; avatar: string; grade_level: string };
    rank: number; isLeader: boolean; weekScore: number;
    answered: number; accuracy: number; activeDays: number; badges: number; streak: number; level: number;
    highlights: string[];
  }>;
}


const RANK_LABELS = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"];
function rankLabel(rank: number): string { return RANK_LABELS[rank - 1] || `رقم ${rank}`; }

/** «لوحة شرف صوتية للعيلة»: Rafiq announces the week's real achievements
 *  like a presenter; shareable with the family (Web Share / print PDF). */
function Inner() {
  const { activeChild } = useApp();
  const [data, setData] = useState<Board | null>(null);
  const [shared, setShared] = useState("");
  // Announcer audio is generated on the server with the Phonon natural
  // voice only; "pending" means Phonon is down and we retry — the robot
  // voice is never substituted.
  const [voiceState, setVoiceState] = useState<"idle" | "loading" | "playing" | "pending">("idle");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => { audioRef.current?.pause(); }, []);
  async function playAnnouncer() {
    if (voiceState === "playing") { audioRef.current?.pause(); setVoiceState("idle"); return; }
    if (voiceState === "loading") return;
    setVoiceState("loading");
    try {
      const r = await fetch("/api/learn/honor-voice", { method: "POST", cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (!j || j.state !== "ready" || !j.cacheKey) { setVoiceState("pending"); return; }
      const audio = new Audio(`/api/learn/honor-voice?key=${encodeURIComponent(j.cacheKey)}`);
      audioRef.current = audio;
      audio.onended = () => setVoiceState("idle");
      audio.onerror = () => setVoiceState("pending");
      await audio.play();
      setVoiceState("playing");
    } catch { setVoiceState("pending"); }
  }

  useEffect(() => { void wowGet("honor-voice").then((j) => j && setData(j)); }, [activeChild?.id]);

  async function share() {
    if (!data) return;
    const text = `لوحة شرف عيلتنا الأسبوع ده 🏆\n${data.script}`;
    try {
      if (navigator.share) { await navigator.share({ title: "لوحة شرف العيلة", text }); setShared("اتشاركت ✅"); return; }
      await navigator.clipboard.writeText(text);
      setShared("اتنسخت — الصقها وابعتها للعيلة ✅");
    } catch { setShared(""); }
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="print:hidden">
        <WowHeader Icon={Megaphone} cls="bg-[#E6A817]/15 text-[#9A6B16]" featureId="honor-voice"
          title="لوحة شرف صوتية للعيلة"
          sub="رفيق المذيع يعلن إنجازات الأسبوع بصوته الطبيعي، مترتبة بنتيجة الأسبوع من أرقامكم الحقيقية" />
      </div>
      {!data ? (
        <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />
      ) : (
        <>
          <section className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4 print:hidden" data-testid="honor-voice-script">
            <p className="font-bold text-[#1F242B] leading-loose">{data.script}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void playAnnouncer()} data-testid="honor-voice-play"
                className="tactile-btn tactile-btn-teal px-6 py-3 rounded-2xl font-extrabold inline-flex items-center gap-2 min-h-[48px]">
                <Volume2 className="w-5 h-5" aria-hidden="true" />
                {voiceState === "playing" ? "وقف الإعلان" : voiceState === "loading" ? "رفيق بيجهّز الإعلان بصوته الطبيعي…" : "اسمع إعلان رفيق"}
              </button>
              <button type="button" onClick={() => void share()}
                className="tactile-btn tactile-btn-soft px-5 py-3 rounded-2xl font-extrabold inline-flex items-center gap-2 min-h-[48px]">
                <Share2 className="w-4 h-4" aria-hidden="true" /> شارك مع العيلة
              </button>
              <button type="button" onClick={() => window.print()}
                className="tactile-btn tactile-btn-primary px-5 py-3 rounded-2xl font-extrabold inline-flex items-center gap-2 min-h-[48px] cursor-pointer">
                <Printer className="w-4 h-4" aria-hidden="true" /> اطبع / PDF
              </button>
              <Link href="/honor" className="tactile-btn tactile-btn-soft px-5 py-3 rounded-2xl font-extrabold inline-flex items-center gap-2 min-h-[48px]">
                <Award className="w-4 h-4" aria-hidden="true" /> لوحة الشرف
              </Link>
            </div>
            {voiceState === "pending" && (
              <div className="font-extrabold text-[#C44A20]">الصوت الطبيعي بيتجهّز دلوقتي، جرّب تاني بعد شوية — مش هنبدّله بصوت روبوت.</div>
            )}
            {shared && <div className="font-extrabold text-[#146B5E]">{shared}</div>}
          </section>
          <div className="grid sm:grid-cols-2 gap-4">
            {data.children.map((c) => (
              <section key={c.child.id} className="tactile-card rounded-3xl p-6 text-center space-y-3">
                <div className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 font-extrabold ${c.rank === 1 ? "bg-[#E6A817] text-[#3D2C00]" : "bg-[#2457A7]/12 text-[#2457A7]"}`}>
                  <Award className="w-4 h-4" aria-hidden="true" />
                  المركز {rankLabel(c.rank)}{c.rank === 1 ? " — بطل الأسبوع" : ""}
                </div>
                <ChildAvatarBadge avatar={c.child.avatar} size="xl" label={c.child.name} className="mx-auto" />
                <div className="font-extrabold text-2xl">{c.child.name}</div>
                <div className="text-lg font-extrabold text-[#146B5E]">نتيجة الأسبوع {c.weekScore} من ١٠٠</div>
                <div className="text-xs font-bold text-[#5C6370]">{c.child.grade_level} • المستوى {c.level} • من {data.weekFrom} لـ {data.weekTo}</div>
                <ul className="space-y-2 text-right">
                  {c.highlights.map((h, i) => {
                    const { Icon, cls } = HIGHLIGHT_META[honorHighlightKind(h)];
                    return (
                      <li key={i} className="rounded-2xl bg-[#F2EADB]/70 p-3 font-bold flex items-center gap-2.5">
                        <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${cls}`}>
                          <Icon className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1 text-sm sm:text-base">{h}</span>
                      </li>
                    );
                  })}
                </ul>
                <div className="grid grid-cols-3 gap-2 text-center font-extrabold">
                  <div className="rounded-2xl bg-[#146B5E]/10 p-2">{c.answered}<div className="text-[11px] text-[#5C6370]">سؤال</div></div>
                  <div className="rounded-2xl bg-[#2457A7]/10 p-2">{c.accuracy}%<div className="text-[11px] text-[#5C6370]">دقة</div></div>
                  <div className="rounded-2xl bg-[#E6A817]/15 p-2">{c.badges}<div className="text-[11px] text-[#5C6370]">شارة</div></div>
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
