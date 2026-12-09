"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, GraduationCap, MoonStar } from "lucide-react";
import { useApp } from "./AppProvider";
import { NewBadge } from "./NewBadge";
import { wowGet } from "./WowShared";

function Tile({ href, Icon, cls, title, sub, featureId, testId }: {
  href: string; Icon: typeof GraduationCap; cls: string; title: string; sub: string; featureId: string; testId: string;
}) {
  return (
    <Link href={href} data-testid={testId}
      className="tactile-card tactile-card-interactive rounded-3xl px-3.5 py-3 flex items-center gap-2.5 min-h-[64px]">
      <span className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${cls}`}>
        <Icon className="w-5 h-5" aria-hidden="true" />
      </span>
      <span className="flex-1 min-w-0">
        <span className="flex flex-wrap items-center gap-1.5 font-extrabold text-sm text-[#1F242B] leading-snug">
          {title} <NewBadge featureId={featureId} />
        </span>
        <span className="block text-[11px] sm:text-xs font-bold text-[#5C6370] leading-snug">{sub}</span>
      </span>
      <ChevronLeft className="w-4 h-4 shrink-0 text-[#5C6370]" aria-hidden="true" />
    </Link>
  );
}

/** «النهارده» compact tiles only: today's mini-tutor plan + bedtime story. */
export function TodayWowTiles() {
  const { activeChild } = useApp();
  const [peek, setPeek] = useState<{ tutorTasks: number; tutorMinutes: number; weakWords: number; isFriday: boolean } | null>(null);
  useEffect(() => {
    let alive = true;
    void wowGet("home").then((j) => { if (alive && j) setPeek(j); });
    return () => { alive = false; };
  }, [activeChild?.id]);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="today-wow">
      <Tile href="/mini-tutor" Icon={GraduationCap} cls="bg-[#B85C38]/12 text-[#B85C38]"
        title="مدرس خصوصي مصغر" featureId="mini-tutor" testId="today-mini-tutor"
        sub={peek?.isFriday ? "الجمعة إجازة 🌴" : peek ? `خطة النهارده: ${peek.tutorTasks} مهام في ${peek.tutorMinutes} دقيقة` : "خطة النهارده على قد أدائك"} />
      <Tile href="/bedtime-story" Icon={MoonStar} cls="bg-[#3B3F8F]/12 text-[#3B3F8F]"
        title="قصة قبل النوم من كلماتك" featureId="bedtime-story" testId="today-bedtime-story"
        sub={peek?.weakWords ? `قصة بصوت رفيق فيها ${Math.min(6, peek.weakWords)} من كلماتك الصعبة` : "قصة بصوت رفيق قبل النوم"} />
    </div>
  );
}
