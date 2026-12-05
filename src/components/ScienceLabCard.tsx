"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, FlaskConical, ShieldAlert, SlidersHorizontal } from "lucide-react";
import type { ScienceLabSummary } from "@/lib/science-lab";

export function ScienceLabCard({ folderId }: { folderId: string }) {
  const [labs, setLabs] = useState<ScienceLabSummary[] | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/science-lab?folderId=${encodeURIComponent(folderId)}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active) return;
        setLabs(Array.isArray(json?.labs) ? (json.labs as ScienceLabSummary[]) : []);
      })
      .catch(() => {
        if (active) setLabs([]);
      });
    return () => {
      active = false;
    };
  }, [folderId]);

  const grouped = useMemo(() => {
    if (!labs || labs.length === 0) return [];
    const map = new Map<string, ScienceLabSummary[]>();
    for (const lab of labs) {
      const key = lab.chapter_name || "التجارب العملية";
      const arr = map.get(key) || [];
      arr.push(lab);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  }, [labs]);

  if (!labs || labs.length === 0) return null;

  const doneCount = labs.filter((l) => l.progress?.completed).length;

  return (
    <section className="mb-8 tactile-card rounded-3xl p-5 sm:p-6 space-y-4" data-testid="science-lab-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#146B5E]/12 text-[#146B5E] text-xs font-extrabold">
            <FlaskConical className="w-3.5 h-3.5" />
            <span>مختبر العلوم</span>
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B]">
            تجارب عملية آمنة بأدوات المنزل لكل درس
          </h2>
        </div>
        <div className="px-3.5 py-1.5 rounded-2xl bg-[#F2EADB] border border-[#E4D9C8] text-xs font-extrabold text-[#1F242B]">
          أنجزت {doneCount} من {labs.length} تجربة
        </div>
      </div>

      <div className="space-y-4">
        {grouped.map(([chapter, items]) => (
          <div key={chapter} className="space-y-2">
            <h3 className="text-xs font-extrabold text-[#5C6370]">{chapter}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {items.map((lab) => {
                const done = Boolean(lab.progress?.completed);
                return (
                  <Link
                    key={lab.id}
                    href={`/lab/${lab.id}`}
                    className={`rounded-2xl p-4 border-2 transition-all flex items-center justify-between gap-3 group ${
                      done
                        ? "bg-[#146B5E]/6 border-[#146B5E]/35 hover:border-[#146B5E]"
                        : "bg-[#FAF6EE] border-[#E4D9C8] hover:border-[#2457A7]/60"
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {done && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#146B5E] text-[#FFFDF9] text-[10px] font-extrabold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>تمت</span>
                          </span>
                        )}
                        {lab.needs_adult && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#9A6B16]/15 text-[#9A6B16] text-[10px] font-extrabold">
                            <ShieldAlert className="w-3 h-3" />
                            <span>بإشراف بالغ</span>
                          </span>
                        )}
                        {lab.has_sim && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#7A4FB5]/12 text-[#7A4FB5] text-[10px] font-extrabold">
                            <SlidersHorizontal className="w-3 h-3" />
                            <span>محاكاة</span>
                          </span>
                        )}
                      </div>
                      <div className="font-extrabold text-sm text-[#1F242B] truncate group-hover:text-[#2457A7]">
                        {lab.title}
                      </div>
                      <div className="text-xs text-[#5C6370] truncate">{lab.unit_name}</div>
                    </div>
                    <ArrowLeft className="w-4 h-4 text-[#5C6370] group-hover:text-[#2457A7] shrink-0" />
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
