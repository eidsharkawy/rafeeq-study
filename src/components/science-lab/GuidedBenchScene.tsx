"use client";

import React, { useState } from "react";
import { Sparkles } from "lucide-react";
import { pickToolIcon } from "@/lib/science-lab-workbench";
import {
  LabDragGhost,
  LabDropZone,
  LabObservationBanner,
  LabShelfItem,
  useLabDrag,
  useLabSounds,
} from "./LabDragKit";

export function GuidedBenchScene({
  tools,
  steps,
  observe,
}: {
  tools: string[];
  steps: Array<{ text: string }>;
  observe: string;
}) {
  const play = useLabSounds();
  const safeTools = tools.length > 0 ? tools : ["أدوات التجربة"];
  const [placed, setPlaced] = useState<Record<number, boolean>>({});
  const [executed, setExecuted] = useState(false);

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone !== "bench") return;
      const idx = Number(item.replace("tool-", ""));
      if (Number.isInteger(idx)) {
        setPlaced((p) => ({ ...p, [idx]: true }));
      }
    },
    onTap: (item) => {
      const idx = Number(item.replace("tool-", ""));
      if (Number.isInteger(idx)) {
        setPlaced((p) => ({ ...p, [idx]: true }));
      }
    },
  });

  const placedCount = safeTools.filter((_, i) => Boolean(placed[i])).length;
  const allPlaced = placedCount === safeTools.length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {safeTools.map((t, idx) => (
          <LabShelfItem
            key={idx}
            id={`tool-${idx}`}
            label={t}
            icon={pickToolIcon(t)}
            color="#2457A7"
            used={Boolean(placed[idx])}
            onStartDrag={startDrag}
          />
        ))}
      </div>

      <LabDropZone
        zoneId="bench"
        active={Boolean(drag)}
        isOver={drag?.overZoneId === "bench"}
        registerZone={registerZone}
        label={`منضدة المختبر (${placedCount} / ${safeTools.length} أدوات جاهزة)`}
        hint="اسحب الأدوات وضعها هنا"
      >
        <div className="min-h-[112px] flex flex-col items-center justify-center gap-3 p-2">
          {placedCount === 0 ? (
            <div className="text-xs sm:text-sm font-bold text-[#5C6370]">
              اسحب الأدوات من الرف بالأعلى وضعها على منضدة التجربة 👇
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {safeTools.map((t, idx) =>
                placed[idx] ? (
                  <div
                    key={idx}
                    className={`px-3 py-2 rounded-2xl border-2 border-[#146B5E]/35 bg-[#FFFDF9] flex items-center gap-2 shadow-sm ${
                      executed ? "animate-bounce" : ""
                    }`}
                  >
                    <span className="text-xl">{pickToolIcon(t)}</span>
                    <span className="text-xs font-extrabold text-[#1F242B]">{t}</span>
                  </div>
                ) : null
              )}
            </div>
          )}

          {allPlaced && !executed && (
            <button
              type="button"
              onClick={() => {
                play("complete");
                setExecuted(true);
              }}
              className="tactile-btn tactile-btn-primary px-5 py-2.5 rounded-2xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>شغّل التجربة وشاهد النتيجة!</span>
            </button>
          )}
        </div>
      </LabDropZone>

      {executed && steps.length > 0 && (
        <div className="rounded-2xl bg-[#FFFDF9] border border-[#E4D9C8] p-3 text-xs font-bold text-[#5C6370] space-y-1">
          {steps.slice(0, 3).map((s, i) => (
            <div key={i}>
              ✓ {i + 1}. {s.text}
            </div>
          ))}
        </div>
      )}

      <LabObservationBanner
        tone={executed ? "success" : "info"}
        text={
          executed
            ? observe || "اكتملت المحاكاة بنجاح! راقب التغيّر الذي حدث وسجّل ملاحظاتك."
            : allPlaced
              ? "ممتاز! كل الأدوات على المنضدة — اضغط «شغّل التجربة وشاهد النتيجة!»"
              : `تبقى ${safeTools.length - placedCount} أدوات لنقلها إلى منضدة التجربة.`
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}
