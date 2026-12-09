"use client";
import React, { useEffect, useState } from "react";
import { Map as MapIcon } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { RafiqAvatar } from "@/components/learn/RafiqAvatar";
import type { EquippedLook } from "@/lib/rafiq-companion-core";

interface Journey {
  subject: { id: string; name: string; color: string };
  pct: number;
  stations: Array<{ id: string; name: string; total: number; done: number; pct: number; state: "done" | "current" | "ahead" }>;
}
function Inner() {
  const { activeChild } = useApp();
  const [data, setData] = useState<Journey[] | null>(null);
  const [look, setLook] = useState<Record<string, { id?: string; emoji: string }>>({});
  useEffect(() => {
    fetch("/api/learn/journey", { cache: "no-store" }).then((r) => r.json())
      .then((j) => { setData(j.journey || []); setLook(j.look || {}); }).catch(() => setData([]));
  }, [activeChild?.id]);
  if (data === null) return <div className="max-w-3xl mx-auto h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;
  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <section className="tactile-card rounded-3xl p-6 text-center space-y-2">
        <MapIcon className="w-10 h-10 text-[#146B5E] mx-auto" />
        <h1 className="text-2xl sm:text-3xl font-extrabold">خريطة رحلة التعلم</h1>
        <p className="text-sm font-bold text-[#5C6370]">كل مادة رحلة، وكل وحدة محطة. رفيق بيتحرك معاك كل ما تتقدم في الوحدات بجد</p>
      </section>
      {!data.length && <section className="tactile-card rounded-3xl p-8 text-center font-extrabold">لسه مفيش مواد بوحدات</section>}
      {data.map((j) => (
        <section key={j.subject.id} className="tactile-card rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-extrabold text-lg" style={{ color: j.subject.color }}>{j.subject.name}</h2>
            <span className="font-extrabold text-[#146B5E]">{j.pct}% من الرحلة</span>
          </div>
          <div className="relative">
            <div className="absolute top-6 right-6 left-6 h-2 rounded-full bg-[#F2EADB] border border-[#E4D9C8]" />
            <div className="absolute top-6 right-6 h-2 rounded-full bg-[#146B5E]" style={{ width: `calc((100% - 3rem) * ${j.pct / 100})` }} />
            <div className="relative flex justify-between gap-1 overflow-x-auto pb-1">
              {j.stations.map((s) => (
                <div key={s.id} className="flex flex-col items-center min-w-[76px] text-center space-y-1">
                  <div className={`relative w-12 h-12 rounded-full flex items-center justify-center text-xl border-4 ${
                    s.state === "done" ? "bg-[#146B5E] border-[#146B5E] text-white"
                    : s.state === "current" ? "bg-[#FFF1D6] border-[#E38B1F]"
                    : "bg-white border-[#E4D9C8] opacity-70"}`}>
                    {s.state === "done" ? "🏁" : s.state === "current" ? "📍" : "🔒"}
                    {s.state === "current" && (
                      <span className="absolute -top-12 right-1/2 translate-x-1/2 pt-3">
                        <RafiqAvatar
                          mood="thinking"
                          bob
                          equipped={Object.fromEntries(
                            Object.entries(look).filter(([, v]) => v?.id).map(([slot, v]) => [slot, v.id])
                          ) as EquippedLook}
                          className="w-9"
                        />
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-extrabold leading-tight">{s.name}</div>
                  <div className="text-[11px] font-bold text-[#5C6370]">{s.pct}% ({s.done}/{s.total})</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
