"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  ChevronLeft,
  Compass,
  Ear,
  FlaskConical,
  Gamepad2,
  Keyboard,
  Layers,
  Map as MapIcon,
  Puzzle,
  Sparkles,
  Swords,
  Timer,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { BATTLE_THEMES } from "@/lib/game-characters";
import { useBattleTheme } from "@/components/learn/useBattleTheme";
import { ThemePairPreview } from "@/components/learn/BattleCharacters";

const ENGLISH_ARCADE = [
  {
    href: "/play/all-words/word-catch",
    title: "صياد الكلمات",
    desc: "اصطد البالون الصح قبل ما يطير",
    Icon: Sparkles,
    color: "bg-[#C44A20]",
    needsWords: 2,
  },
  {
    href: "/play/all-words/memory-flip",
    title: "لعبة الذاكرة",
    desc: "اقلب البطاقات وطابق الكلمة بمعناها",
    Icon: Layers,
    color: "bg-[#7A4FB5]",
    needsWords: 2,
  },
  {
    href: "/play/all-words/sentence-hero",
    title: "سباق البطل",
    desc: "اسبق المنافس بشخصيتك المختارة",
    Icon: Gamepad2,
    color: "bg-[#146B5E]",
    needsWords: 2,
  },
  {
    href: "/play/all-words/listen-pick",
    title: "اسمع واختار",
    desc: "اسمع النطق الإنجليزي واختار المعنى",
    Icon: Ear,
    color: "bg-[#2457A7]",
    needsWords: 2,
  },
  {
    href: "/play/all-words/match-pairs",
    title: "توصيل الكلمات",
    desc: "وصّل كل كلمة إنجليزية بمعناها",
    Icon: Puzzle,
    color: "bg-[#9A6B16]",
    needsWords: 2,
  },
  {
    href: "/play/all-words/spell-builder",
    title: "رتّب الحروف",
    desc: "ركّب حروف الكلمة الإنجليزية صح",
    Icon: Keyboard,
    color: "bg-[#B85C38]",
    needsWords: 1,
  },
  {
    href: "/word-sprint",
    title: "تحدي الكلمات في دقيقة",
    desc: "كام كلمة إنجليزية تقدر تحلها في 60 ثانية؟",
    Icon: Timer,
    color: "bg-[#7A4FB5]",
    needsWords: 2,
  },
];

const ADVENTURE_GAMES = [
  {
    href: "/adventure",
    title: "مغامرة رفيق",
    desc: "قصة تفاعلية بأبواب تتفتح بإجاباتك",
    Icon: Compass,
    color: "bg-[#C44A20]",
  },
  {
    href: "/treasure-map",
    title: "خريطة الكنز",
    desc: "اجمع مفاتيح الجزر وافتح صندوق الكنز",
    Icon: MapIcon,
    color: "bg-[#146B5E]",
  },
  {
    href: "/virtual-lab",
    title: "المعمل التفاعلي",
    desc: "اسحب الأدوات وجرّب التفاعلات العلمية بنفسك",
    Icon: FlaskConical,
    color: "bg-[#2457A7]",
  },
  {
    href: "/duel",
    title: "تحدي أخ مباشر",
    desc: "نافس أخوك في نفس الأسئلة في نفس الوقت",
    Icon: Swords,
    color: "bg-[#7A4FB5]",
  },
  {
    href: "/family-live",
    title: "تحدي العيلة المباشر",
    desc: "مسابقة جماعية لبابا وماما والأولاد",
    Icon: Users,
    color: "bg-[#9A6B16]",
  },
  {
    href: "/times-tables",
    title: "تحدي جدول الضرب",
    desc: "تدريب سريع ومعركة مع جدول الضرب",
    Icon: Gamepad2,
    color: "bg-[#146B5E]",
  },
];

export default function GamesArcadePage() {
  const { activeChild, character } = useApp();
  const { themeId, theme, setTheme } = useBattleTheme(activeChild?.id);
  const [wordCount, setWordCount] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/words", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (alive) setWordCount(Array.isArray(j?.words) ? j.words.length : 0);
      })
      .catch(() => {
        if (alive) setWordCount(0);
      });
    return () => {
      alive = false;
    };
  }, [activeChild?.id]);

  return (
    <AppShell>
      <div className="max-w-4xl mx-auto space-y-6 pb-8">
        <section
          className="tactile-card rounded-3xl p-5 sm:p-6 space-y-2 border-2 border-[#E4D9C8]"
          style={{ background: `linear-gradient(135deg, ${theme.skyFrom} 0%, ${theme.skyTo} 100%)` }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B] flex items-center gap-2.5">
                <span className="w-11 h-11 rounded-2xl bg-[#C44A20] text-[#FFFDF9] flex items-center justify-center shrink-0">
                  <Gamepad2 className="w-6 h-6" aria-hidden="true" />
                </span>
                صالة الألعاب التفاعلية والشخصيات
              </h1>
              <p className="text-sm font-bold text-[#5C6370]">
                اختار الشخصيات اللي تحبها والعب ألعاب كل المواد والمغامرات — شخصيتك المختارة بتظهر معاك في كل المعارك والألعاب!
              </p>
            </div>
            <span className="px-3.5 py-2 rounded-2xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-extrabold text-[#1F242B]">
              شخصيتك الحالية: {theme.heroEmoji} {theme.label} {theme.villainEmoji}
            </span>
          </div>
        </section>

        {/* اختيار الشخصيات */}
        <section className="space-y-3" data-testid="character-theme-picker">
          <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B]">
            1. اختار شخصيتك للعب والمعارك
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {BATTLE_THEMES.map((t) => {
              const active = t.id === themeId;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTheme(t.id)}
                  aria-pressed={active}
                  className={`tactile-card rounded-3xl p-3.5 text-center space-y-2 transition-all cursor-pointer border-2 ${
                    active
                      ? "border-[#146B5E] ring-4 ring-[#146B5E]/25 bg-[#FFFDF9]"
                      : "border-[#E4D9C8] bg-[#FFFDF9] hover:border-[#2457A7]/60"
                  }`}
                >
                  <ThemePairPreview themeId={t.id} girl={character === "girl"} />
                  <div className="font-extrabold text-sm text-[#1F242B]">{t.label}</div>
                  <div className="text-[11px] font-bold text-[#5C6370]">
                    {t.heroEmoji} ضد {t.villainEmoji}
                  </div>
                  <div
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                      active ? "bg-[#146B5E] text-white" : "bg-[#F2EADB] text-[#5C6370]"
                    }`}
                  >
                    {active ? (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" /> مختارة
                      </>
                    ) : (
                      "اختار دي"
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="tactile-card rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
              <Gamepad2 className="w-5 h-5 text-[#C44A20] shrink-0" aria-hidden="true" />
              <span>ألعاب كل المواد</span>
            </h2>
            <p className="text-sm font-bold text-[#5C6370]">العربي والرياضيات والعلوم والدراسات والدين — افتح أي درس وادخل تبويب «اختبار» هتلاقي ألعابه بمحتواه.</p>
          </div>
          <Link href="/library" className="tactile-btn tactile-btn-primary min-h-[48px] px-5 py-2.5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-1.5">
            <span>اختار مادة والعب</span>
            <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          </Link>
        </section>

        {/* ألعاب اللغة الإنجليزية التفاعلية */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B]">
              2. ألعاب اللغة الإنجليزية التفاعلية
            </h2>
            {wordCount !== null && (
              <span className="text-xs font-extrabold text-[#2457A7] bg-[#2457A7]/10 px-3 py-1 rounded-full">
                {wordCount} كلمة جاهزة للعب
              </span>
            )}
          </div>
          {wordCount === 0 ? (
            <div className="tactile-card rounded-3xl p-5 text-center space-y-2">
              <p className="font-extrabold text-[#1F242B]">لسه مفيش كلمات إنجليزي في حسابك</p>
              <p className="text-xs font-bold text-[#5C6370]">
                افتح مادة اللغة الإنجليزية من المكتبة أو الصفحة الرئيسية عشان تلاقي كلمات الدروس وألعابها فوراً!
              </p>
              <Link href="/library" className="tactile-btn tactile-btn-teal inline-flex px-5 py-2.5 rounded-xl text-sm font-extrabold">
                افتح المكتبة
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {ENGLISH_ARCADE.map((g) => {
                const Icon = g.Icon;
                const locked = wordCount !== null && wordCount < g.needsWords;
                if (locked) return null;
                return (
                  <Link
                    key={g.href}
                    href={g.href}
                    className="tactile-card tactile-card-interactive rounded-3xl p-4 flex items-center gap-3.5 group"
                  >
                    <div className={`w-12 h-12 rounded-2xl ${g.color} text-white flex items-center justify-center shrink-0`}>
                      <Icon className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-extrabold text-base text-[#1F242B] group-hover:text-[#C44A20]">
                        {g.title}
                      </div>
                      <div className="text-xs font-bold text-[#5C6370]">{g.desc}</div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* ألعاب ومغامرات وتحديات */}
        <section className="space-y-3">
          <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B]">
            3. مغامرات وتحديات لكل المواد
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {ADVENTURE_GAMES.map((g) => {
              const Icon = g.Icon;
              return (
                <Link
                  key={g.href}
                  href={g.href}
                  className="tactile-card tactile-card-interactive rounded-3xl p-4 flex items-center gap-3.5 group"
                >
                  <div className={`w-12 h-12 rounded-2xl ${g.color} text-white flex items-center justify-center shrink-0`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-base text-[#1F242B] group-hover:text-[#C44A20]">
                      {g.title}
                    </div>
                    <div className="text-xs font-bold text-[#5C6370]">{g.desc}</div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
