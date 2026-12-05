"use client";

import React, { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import type { ScienceLabSimSpec } from "@/lib/science-lab";

function ShadowSim() {
  const [angle, setAngle] = useState(45);
  const rad = (angle * Math.PI) / 180;
  const sunX = 160 - Math.cos(rad) * 110;
  const sunY = 125 - Math.sin(rad) * 95;
  const shadowLen = Math.round(Math.min(130, 56 / Math.tan(rad)));
  const note =
    angle <= 30
      ? "الشمس منخفضة (الصباح الباكر أو قبل الغروب) ← الظل طويل جداً."
      : angle >= 70
        ? "الشمس قريبة من منتصف السماء (الظهيرة) ← الظل قصير جداً."
        : "زاوية متوسطة ← طول الظل متوسط ويتجه عكس مصدر الضوء.";

  return (
    <div className="space-y-3">
      <svg viewBox="0 0 320 150" className="w-full h-44 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8]" aria-hidden="true">
        <line x1="20" y1="125" x2="300" y2="125" stroke="#B5A996" strokeWidth="2" />
        <line x1="160" y1="70" x2="160" y2="125" stroke="#1F242B" strokeWidth="5" strokeLinecap="round" />
        <line x1="160" y1="125" x2={160 + shadowLen} y2="125" stroke="#5C6370" strokeWidth="6" strokeLinecap="round" opacity="0.65" />
        <line x1={sunX} y1={sunY} x2="160" y2="70" stroke="#9A6B16" strokeWidth="1.5" strokeDasharray="4 4" />
        <circle cx={sunX} cy={sunY} r="13" fill="#F59E0B" />
      </svg>
      <label className="block space-y-1.5">
        <div className="flex items-center justify-between text-xs font-bold text-[#1F242B]">
          <span>ارتفاع الشمس (الزاوية)</span>
          <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[#9A6B16]">{angle}°</span>
        </div>
        <input
          type="range"
          min={15}
          max={85}
          value={angle}
          onChange={(e) => setAngle(Number(e.target.value))}
          className="w-full accent-[#C44A20] cursor-pointer"
        />
      </label>
      <p className="text-xs font-bold text-[#146B5E] bg-[#146B5E]/10 px-3 py-2 rounded-xl">{note}</p>
    </div>
  );
}

function TempStateSim() {
  const [temp, setTemp] = useState(25);
  const state =
    temp < 0
      ? { label: "حالة صلبة (ثلج)", desc: "الجزيئات متماسكة جداً وتهتز في موضعها فقط.", color: "#2457A7", spread: 0 }
      : temp < 100
        ? { label: "حالة سائلة (ماء)", desc: "الجزيئات تتحرك بحرية نسبية وتنزلق فوق بعضها.", color: "#146B5E", spread: 8 }
        : { label: "حالة غازية (بخار ماء)", desc: "الجزيئات تتحرك بسرعة كبيرة وتتباعد في كل الاتجاهات.", color: "#C44A20", spread: 20 };

  const dots = [
    [130, 82],
    [150, 82],
    [170, 82],
    [140, 100],
    [160, 100],
    [180, 100],
    [135, 118],
    [155, 118],
    [175, 118],
  ];

  return (
    <div className="space-y-3">
      <svg viewBox="0 0 320 150" className="w-full h-44 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8]" aria-hidden="true">
        <rect x="105" y="42" width="110" height="92" rx="12" fill="#FFFDF9" stroke="#B5A996" strokeWidth="2.5" />
        {dots.map(([x, y], idx) => {
          const dx = (idx % 3 - 1) * state.spread;
          const dy = temp >= 100 ? -(idx % 4) * 14 : (Math.floor(idx / 3) - 1) * (state.spread * 0.4);
          return <circle key={idx} cx={x + dx} cy={y + dy} r="6.5" fill={state.color} opacity="0.88" />;
        })}
      </svg>
      <label className="block space-y-1.5">
        <div className="flex items-center justify-between text-xs font-bold text-[#1F242B]">
          <span>درجة الحرارة</span>
          <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[#1F242B]" dir="ltr">{temp}°C</span>
        </div>
        <input
          type="range"
          min={-20}
          max={120}
          value={temp}
          onChange={(e) => setTemp(Number(e.target.value))}
          className="w-full accent-[#2457A7] cursor-pointer"
        />
      </label>
      <div className="text-xs font-bold px-3 py-2 rounded-xl bg-[#F2EADB] text-[#1F242B]">
        <span style={{ color: state.color }}>{state.label}:</span> {state.desc}
      </div>
    </div>
  );
}

function SoundWaveSim() {
  const [strength, setStrength] = useState(5);
  const amp = 6 + strength * 4;
  const path = `M 20 75 Q 65 ${75 - amp}, 110 75 T 200 75 T 290 75`;
  const label =
    strength <= 3
      ? "اهتزاز ضعيف ← صوت منخفض الشدة (خافت)."
      : strength >= 8
        ? "اهتزاز قوي ← سعة موجة كبيرة وصوت مرتفع الشدة."
        : "اهتزاز متوسط ← صوت متوسط الشدة.";

  return (
    <div className="space-y-3">
      <svg viewBox="0 0 320 150" className="w-full h-44 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8]" aria-hidden="true">
        <line x1="20" y1="75" x2="300" y2="75" stroke="#E4D9C8" strokeWidth="2" strokeDasharray="4 4" />
        <path d={path} fill="none" stroke="#7A4FB5" strokeWidth="4" strokeLinecap="round" />
      </svg>
      <label className="block space-y-1.5">
        <div className="flex items-center justify-between text-xs font-bold text-[#1F242B]">
          <span>شدة الاهتزاز</span>
          <span className="px-2 py-0.5 rounded-full bg-[#7A4FB5]/12 text-[#7A4FB5]">{strength} / 10</span>
        </div>
        <input
          type="range"
          min={1}
          max={10}
          value={strength}
          onChange={(e) => setStrength(Number(e.target.value))}
          className="w-full accent-[#7A4FB5] cursor-pointer"
        />
      </label>
      <p className="text-xs font-bold text-[#7A4FB5] bg-[#7A4FB5]/10 px-3 py-2 rounded-xl">{label}</p>
    </div>
  );
}

export function ScienceLabSim({ sim }: { sim: ScienceLabSimSpec }) {
  return (
    <section className="tactile-card rounded-3xl p-5 space-y-3" data-testid="science-lab-sim">
      <div className="flex items-center gap-2">
        <span className="w-8 h-8 rounded-xl bg-[#7A4FB5]/12 text-[#7A4FB5] flex items-center justify-center shrink-0">
          <SlidersHorizontal className="w-4 h-4" />
        </span>
        <div>
          <h2 className="font-extrabold text-sm sm:text-base text-[#1F242B]">
            {sim.title || "محاكاة تفاعلية سريعة"}
          </h2>
          {sim.caption && <p className="text-xs text-[#5C6370]">{sim.caption}</p>}
        </div>
      </div>
      {sim.type === "shadow" && <ShadowSim />}
      {sim.type === "temp-state" && <TempStateSim />}
      {sim.type === "sound-wave" && <SoundWaveSim />}
    </section>
  );
}
