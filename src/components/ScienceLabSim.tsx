"use client";

import React, { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import type { ScienceLabSimSpec } from "@/lib/science-lab";

function ToggleChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3 py-1.5 rounded-xl border text-xs font-extrabold cursor-pointer transition-colors ${
        active
          ? "bg-[#2457A7] border-[#2457A7] text-[#FFFDF9]"
          : "bg-[#FAF6EE] border-[#E4D9C8] text-[#1F242B] hover:border-[#2457A7]"
      }`}
    >
      {children}
    </button>
  );
}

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

function LightReflectSim() {
  const [surface, setSurface] = useState<"smooth" | "rough">("smooth");
  const [angle, setAngle] = useState(45);
  const rad = (angle * Math.PI) / 180;
  const hitX = 160;
  const hitY = 122;
  const srcX = hitX - Math.sin(rad) * 95;
  const srcY = hitY - Math.cos(rad) * 95;
  const refX = hitX + Math.sin(rad) * 95;
  const refY = hitY - Math.cos(rad) * 95;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <ToggleChip active={surface === "smooth"} onClick={() => setSurface("smooth")}>
          سطح أملس لامع (مرآة)
        </ToggleChip>
        <ToggleChip active={surface === "rough"} onClick={() => setSurface("rough")}>
          سطح خشن (خشب / حائط)
        </ToggleChip>
      </div>
      <svg viewBox="0 0 320 150" className="w-full h-44 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8]" aria-hidden="true">
        {/* Surface */}
        {surface === "smooth" ? (
          <line x1="40" y1={hitY} x2="280" y2={hitY} stroke="#2457A7" strokeWidth="5" strokeLinecap="round" />
        ) : (
          <path
            d="M 40 122 L 55 117 L 70 124 L 85 116 L 100 123 L 115 117 L 130 124 L 145 117 L 160 122 L 175 116 L 190 124 L 205 117 L 220 123 L 235 117 L 250 124 L 265 118 L 280 122"
            fill="none"
            stroke="#9A6B16"
            strokeWidth="4"
            strokeLinecap="round"
          />
        )}
        <line x1={hitX} y1="22" x2={hitX} y2={hitY} stroke="#B5A996" strokeWidth="1.5" strokeDasharray="4 4" />
        {/* Incoming beam */}
        <line x1={srcX} y1={srcY} x2={hitX} y2={hitY} stroke="#F59E0B" strokeWidth="4" strokeLinecap="round" />
        <circle cx={srcX} cy={srcY} r="9" fill="#C44A20" />
        {/* Reflected beam(s) */}
        {surface === "smooth" ? (
          <>
            <line x1={hitX} y1={hitY} x2={refX} y2={refY} stroke="#F59E0B" strokeWidth="4" strokeLinecap="round" />
            <circle cx={refX} cy={refY} r="10" fill="#F59E0B" opacity="0.45" />
          </>
        ) : (
          <>
            <line x1={hitX} y1={hitY} x2="105" y2="38" stroke="#F59E0B" strokeWidth="2.5" opacity="0.7" />
            <line x1={hitX} y1={hitY} x2="175" y2="30" stroke="#F59E0B" strokeWidth="2.5" opacity="0.7" />
            <line x1={hitX} y1={hitY} x2="245" y2="55" stroke="#F59E0B" strokeWidth="2.5" opacity="0.7" />
            <line x1={hitX} y1={hitY} x2="265" y2="95" stroke="#F59E0B" strokeWidth="2.5" opacity="0.7" />
          </>
        )}
      </svg>
      <label className="block space-y-1.5">
        <div className="flex items-center justify-between text-xs font-bold text-[#1F242B]">
          <span>زاوية سقوط الضوء</span>
          <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[#2457A7]">{angle}°</span>
        </div>
        <input
          type="range"
          min={20}
          max={70}
          value={angle}
          onChange={(e) => setAngle(Number(e.target.value))}
          className="w-full accent-[#2457A7] cursor-pointer"
        />
      </label>
      <p className="text-xs font-bold px-3 py-2 rounded-xl bg-[#146B5E]/10 text-[#146B5E]">
        {surface === "smooth"
          ? "انعكاس منتظم: يرتد الضوء في خط مستقيم واتجاه واحد محدد مكوناً بقعة ضوء واضحة."
          : "انعكاس غير منتظم: يتشتت الضوء المرتد في اتجاهات مختلفة لأن السطح خشن."}
      </p>
    </div>
  );
}

function LensFocusSim() {
  const [dist, setDist] = useState(5);
  const offset = Math.abs(dist - 5);
  const spotRadius = 5 + offset * 4.5;
  const lensX = 85 + dist * 13;
  const paperX = 275;
  const intensity = Math.round(Math.max(25, 100 - offset * 15));

  return (
    <div className="space-y-3">
      <svg viewBox="0 0 320 150" className="w-full h-44 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8]" aria-hidden="true">
        {/* Parallel rays from flashlight */}
        <rect x="18" y="50" width="28" height="50" rx="6" fill="#1F242B" />
        <line x1="46" y1="54" x2={lensX} y2="54" stroke="#F59E0B" strokeWidth="2.5" />
        <line x1="46" y1="75" x2={lensX} y2="75" stroke="#F59E0B" strokeWidth="2.5" />
        <line x1="46" y1="96" x2={lensX} y2="96" stroke="#F59E0B" strokeWidth="2.5" />
        {/* Convex lens */}
        <ellipse cx={lensX} cy="75" rx="8" ry="34" fill="#2457A7" opacity="0.28" stroke="#2457A7" strokeWidth="2" />
        {/* Converging rays to paper */}
        <line x1={lensX} y1="54" x2={paperX} y2={75 - spotRadius * 0.7} stroke="#F59E0B" strokeWidth="2.5" />
        <line x1={lensX} y1="75" x2={paperX} y2="75" stroke="#F59E0B" strokeWidth="2.5" />
        <line x1={lensX} y1="96" x2={paperX} y2={75 + spotRadius * 0.7} stroke="#F59E0B" strokeWidth="2.5" />
        {/* Paper & bright spot */}
        <rect x={paperX} y="25" width="12" height="100" rx="4" fill="#FFFDF9" stroke="#B5A996" strokeWidth="2" />
        <circle cx={paperX} cy="75" r={spotRadius} fill="#F59E0B" opacity={intensity / 110} />
      </svg>
      <label className="block space-y-1.5">
        <div className="flex items-center justify-between text-xs font-bold text-[#1F242B]">
          <span>بعد العدسة المكبرة عن الورقة</span>
          <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[#C44A20]">
            شدة الإضاءة: {intensity}٪
          </span>
        </div>
        <input
          type="range"
          min={1}
          max={9}
          value={dist}
          onChange={(e) => setDist(Number(e.target.value))}
          className="w-full accent-[#C44A20] cursor-pointer"
        />
      </label>
      <p className="text-xs font-bold px-3 py-2 rounded-xl bg-[#9A6B16]/10 text-[#9A6B16]">
        {offset === 0
          ? "أصغر بقعة ضوئية! تجمّع الضوء في نقطة واحدة يعطي أعلى سطوع وأعلى تركيز للطاقة."
          : "كلما كبرت مساحة البقعة الضوئية قلت شدة الإضاءة والتركيز."}
      </p>
    </div>
  );
}

function WindCarSim() {
  const [sail, setSail] = useState<"small" | "medium" | "large">("medium");
  const [wind, setWind] = useState<"weak" | "medium" | "strong">("medium");
  const sailFactor = sail === "small" ? 1 : sail === "medium" ? 1.5 : 2.1;
  const windFactor = wind === "weak" ? 1 : wind === "medium" ? 1.6 : 2.2;
  const cm = Math.round(sailFactor * windFactor * 22);
  const carX = Math.min(255, 50 + cm * 1.9);
  const sailH = sail === "small" ? 24 : sail === "medium" ? 36 : 48;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-extrabold text-[#5C6370]">الشراع:</span>
          <ToggleChip active={sail === "small"} onClick={() => setSail("small")}>صغير</ToggleChip>
          <ToggleChip active={sail === "medium"} onClick={() => setSail("medium")}>متوسط</ToggleChip>
          <ToggleChip active={sail === "large"} onClick={() => setSail("large")}>كبير</ToggleChip>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-extrabold text-[#5C6370]">الرياح:</span>
          <ToggleChip active={wind === "weak"} onClick={() => setWind("weak")}>ضعيفة</ToggleChip>
          <ToggleChip active={wind === "medium"} onClick={() => setWind("medium")}>متوسطة</ToggleChip>
          <ToggleChip active={wind === "strong"} onClick={() => setWind("strong")}>قوية</ToggleChip>
        </div>
      </div>
      <svg viewBox="0 0 320 140" className="w-full h-40 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8]" aria-hidden="true">
        <line x1="30" y1="110" x2="295" y2="110" stroke="#B5A996" strokeWidth="2.5" />
        {/* Wind arrows */}
        <path d="M 14 55 L 40 55 M 34 50 L 40 55 L 34 60" fill="none" stroke="#2457A7" strokeWidth="2.5" />
        {wind !== "weak" && <path d="M 14 72 L 44 72 M 38 67 L 44 72 L 38 77" fill="none" stroke="#2457A7" strokeWidth="2.5" />}
        {wind === "strong" && <path d="M 14 89 L 48 89 M 42 84 L 48 89 L 42 94" fill="none" stroke="#2457A7" strokeWidth="2.5" />}
        {/* Car + Sail */}
        <rect x={carX} y="88" width="40" height="14" rx="5" fill="#C44A20" />
        <circle cx={carX + 9} cy="105" r="5" fill="#1F242B" />
        <circle cx={carX + 31} cy="105" r="5" fill="#1F242B" />
        <line x1={carX + 20} y1="88" x2={carX + 20} y2={88 - sailH} stroke="#1F242B" strokeWidth="2.5" />
        <polygon points={`${carX + 21},${88 - sailH} ${carX + 38},82 ${carX + 21},82`} fill="#146B5E" opacity="0.88" />
      </svg>
      <div className="flex items-center justify-between text-xs font-extrabold px-3 py-2 rounded-xl bg-[#146B5E]/10 text-[#146B5E]">
        <span>المسافة المقطوعة: {cm} سم</span>
        <span>ثبّت أحد العاملين لتقارن الآخر بدقة!</span>
      </div>
    </div>
  );
}

function RubberBandSim() {
  const [bands, setBands] = useState<1 | 2 | 3>(1);
  const [stretch, setStretch] = useState(4);
  const cm = Math.round(bands * stretch * 11);
  const carX = Math.min(255, 58 + cm * 0.72);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-extrabold text-[#5C6370]">عدد الأشرطة المطاطية:</span>
        {([1, 2, 3] as const).map((n) => (
          <ToggleChip key={n} active={bands === n} onClick={() => setBands(n)}>
            {n === 1 ? "شريط واحد" : n === 2 ? "شريطان" : "3 أشرطة"}
          </ToggleChip>
        ))}
      </div>
      <svg viewBox="0 0 320 135" className="w-full h-36 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8]" aria-hidden="true">
        <line x1="25" y1="105" x2="300" y2="105" stroke="#B5A996" strokeWidth="2.5" />
        <rect x="26" y="65" width="12" height="40" rx="3" fill="#1F242B" />
        {Array.from({ length: bands }, (_, idx) => (
          <line
            key={idx}
            x1="38"
            y1={75 + idx * 8}
            x2={55 + stretch * 4}
            y2={82}
            stroke="#9A6B16"
            strokeWidth="2.5"
            strokeDasharray="4 2"
          />
        ))}
        <rect x={carX} y="78" width="38" height="18" rx="5" fill="#7A4FB5" />
        <circle cx={carX + 9} cy="99" r="5" fill="#1F242B" />
        <circle cx={carX + 29} cy="99" r="5" fill="#1F242B" />
      </svg>
      <label className="block space-y-1.5">
        <div className="flex items-center justify-between text-xs font-bold text-[#1F242B]">
          <span>مقدار الشد</span>
          <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[#7A4FB5]">{stretch} سم</span>
        </div>
        <input
          type="range"
          min={2}
          max={8}
          value={stretch}
          onChange={(e) => setStretch(Number(e.target.value))}
          className="w-full accent-[#7A4FB5] cursor-pointer"
        />
      </label>
      <p className="text-xs font-bold px-3 py-2 rounded-xl bg-[#7A4FB5]/10 text-[#7A4FB5]">
        المسافة المقطوعة: {cm} سم — تزداد قوة الارتداد كلما زاد مقدار الشد أو زاد عدد الأشرطة.
      </p>
    </div>
  );
}

function SoilWaterSim() {
  const [progress, setProgress] = useState(60);
  const sandBottom = Math.round(progress * 0.9);
  const clayBottom = Math.round(progress * 0.22);

  return (
    <div className="space-y-3">
      <svg viewBox="0 0 320 165" className="w-full h-44 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8]" aria-hidden="true">
        {/* Sandy soil (left) */}
        <text x="85" y="20" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#1F242B">تربة رملية (حبيبات كبيرة)</text>
        <rect x="45" y="28" width="80" height="52" rx="8" fill="#E9D8A6" stroke="#B5A996" strokeWidth="2" />
        {[58, 74, 92, 108].map((cx, i) => (
          <circle key={i} cx={cx} cy={52 + (i % 2) * 10} r="5.5" fill="#CA8A04" opacity="0.7" />
        ))}
        <rect x="52" y="96" width="66" height="54" rx="8" fill="#FFFDF9" stroke="#B5A996" strokeWidth="2" />
        <rect x="54" y={148 - sandBottom * 0.5} width="62" height={sandBottom * 0.5} rx="4" fill="#2457A7" opacity="0.65" />

        {/* Clay soil (right) */}
        <text x="235" y="20" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#1F242B">تربة طينية (حبيبات دقيقة)</text>
        <rect x="195" y="28" width="80" height="52" rx="8" fill="#8B6F4E" stroke="#5C4932" strokeWidth="2" />
        <rect x="197" y={30} width="76" height={Math.max(8, 30 - progress * 0.12)} rx="4" fill="#2457A7" opacity="0.45" />
        <rect x="202" y="96" width="66" height="54" rx="8" fill="#FFFDF9" stroke="#B5A996" strokeWidth="2" />
        <rect x="204" y={148 - clayBottom * 0.5} width="62" height={clayBottom * 0.5} rx="4" fill="#2457A7" opacity="0.65" />
      </svg>
      <label className="block space-y-1.5">
        <div className="flex items-center justify-between text-xs font-bold text-[#1F242B]">
          <span>الزمن بعد سكب الماء</span>
          <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[#2457A7]">{progress}٪</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={progress}
          onChange={(e) => setProgress(Number(e.target.value))}
          className="w-full accent-[#2457A7] cursor-pointer"
        />
      </label>
      <p className="text-xs font-bold px-3 py-2 rounded-xl bg-[#146B5E]/10 text-[#146B5E]">
        الرمال فراغاتها واسعة فتُسرّب الماء بسرعة، أما الطين ففراغاته ضيقة فيحتفظ بالماء والعناصر الغذائية للزراعة.
      </p>
    </div>
  );
}

function TectonicPlatesSim() {
  const [mode, setMode] = useState<"divergent" | "convergent" | "transform">("divergent");
  const [step, setStep] = useState(50);
  const shift = Math.round((step / 100) * 34);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <ToggleChip active={mode === "divergent"} onClick={() => setMode("divergent")}>تباعدية (البحر الأحمر)</ToggleChip>
        <ToggleChip active={mode === "convergent"} onClick={() => setMode("convergent")}>تقاربية (جبال الهيمالايا)</ToggleChip>
        <ToggleChip active={mode === "transform"} onClick={() => setMode("transform")}>تطاحنية (صدع انزلاقي)</ToggleChip>
      </div>
      <svg viewBox="0 0 320 155" className="w-full h-44 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8]" aria-hidden="true">
        {/* Asthenosphere */}
        <rect x="15" y="102" width="290" height="40" rx="8" fill="#C44A20" opacity="0.22" />
        <text x="160" y="128" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#C44A20">طبقة الأسينوسفير المرنة (تيارات الحمل)</text>
        {mode === "divergent" && (
          <>
            <rect x={160 - shift - 95} y="62" width="95" height="38" rx="6" fill="#9A6B16" opacity="0.85" />
            <rect x={160 + shift} y="62" width="95" height="38" rx="6" fill="#9A6B16" opacity="0.85" />
            {shift > 4 && (
              <rect x={160 - shift} y="76" width={shift * 2} height="24" rx="4" fill="#2457A7" opacity="0.65" />
            )}
          </>
        )}
        {mode === "convergent" && (
          <>
            <rect x={25 + shift * 0.8} y="62" width="110" height="38" rx="6" fill="#9A6B16" opacity="0.85" />
            <rect x={185 - shift * 0.8} y="62" width="110" height="38" rx="6" fill="#9A6B16" opacity="0.85" />
            <polygon
              points={`135,62 160,${62 - shift * 0.85} 185,62`}
              fill="#5C6370"
            />
          </>
        )}
        {mode === "transform" && (
          <>
            <rect x="45" y={34 + shift * 0.55} width="108" height="44" rx="6" fill="#146B5E" opacity="0.8" />
            <rect x="167" y={62 - shift * 0.55} width="108" height="44" rx="6" fill="#9A6B16" opacity="0.85" />
            <line x1="160" y1="22" x2="160" y2="102" stroke="#C93B3B" strokeWidth="2.5" strokeDasharray="4 3" />
          </>
        )}
      </svg>
      <label className="block space-y-1.5">
        <div className="flex items-center justify-between text-xs font-bold text-[#1F242B]">
          <span>حركة الصفائح</span>
          <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[#C44A20]">{step}٪</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={step}
          onChange={(e) => setStep(Number(e.target.value))}
          className="w-full accent-[#C44A20] cursor-pointer"
        />
      </label>
      <p className="text-xs font-bold px-3 py-2 rounded-xl bg-[#2457A7]/10 text-[#2457A7]">
        {mode === "divergent"
          ? "الحركة التباعدية تنشئ قشرة محيطية جديدة مثل نشأة البحر الأحمر."
          : mode === "convergent"
            ? "تقارب صفيحتين قاريتين يكوّن سلاسل جبال ضخمة مثل الهيمالايا (أو تغوص المحيطية الأثقل أسفل القارية)."
            : "الحركة التطاحنية الانزلاقية تكوّن صدوعاً طويلة مثل صدع سان أندرياس."}
      </p>
    </div>
  );
}

function EquationBalanceSim() {
  const [a, setA] = useState(1); // H2 coeff
  const [b, setB] = useState(1); // O2 coeff
  const [c, setC] = useState(1); // H2O coeff
  const leftH = a * 2;
  const leftO = b * 2;
  const rightH = c * 2;
  const rightO = c * 1;
  const balanced = leftH === rightH && leftO === rightO;

  const adjust = (setter: React.Dispatch<React.SetStateAction<number>>, delta: number) =>
    setter((v) => Math.max(1, Math.min(4, v + delta)));

  return (
    <div className="space-y-3" dir="ltr">
      <div className="p-4 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] flex flex-wrap items-center justify-center gap-3 text-base font-extrabold text-[#1F242B]">
        <div className="inline-flex items-center gap-1.5 bg-[#FFFDF9] px-2.5 py-1.5 rounded-xl border border-[#E4D9C8]">
          <button type="button" onClick={() => adjust(setA, -1)} className="w-6 h-6 rounded-lg bg-[#F2EADB] cursor-pointer">-</button>
          <span className="text-[#2457A7] w-4 text-center">{a}</span>
          <button type="button" onClick={() => adjust(setA, 1)} className="w-6 h-6 rounded-lg bg-[#F2EADB] cursor-pointer">+</button>
          <span>H₂</span>
        </div>
        <span>+</span>
        <div className="inline-flex items-center gap-1.5 bg-[#FFFDF9] px-2.5 py-1.5 rounded-xl border border-[#E4D9C8]">
          <button type="button" onClick={() => adjust(setB, -1)} className="w-6 h-6 rounded-lg bg-[#F2EADB] cursor-pointer">-</button>
          <span className="text-[#2457A7] w-4 text-center">{b}</span>
          <button type="button" onClick={() => adjust(setB, 1)} className="w-6 h-6 rounded-lg bg-[#F2EADB] cursor-pointer">+</button>
          <span>O₂</span>
        </div>
        <span>→</span>
        <div className="inline-flex items-center gap-1.5 bg-[#FFFDF9] px-2.5 py-1.5 rounded-xl border border-[#E4D9C8]">
          <button type="button" onClick={() => adjust(setC, -1)} className="w-6 h-6 rounded-lg bg-[#F2EADB] cursor-pointer">-</button>
          <span className="text-[#146B5E] w-4 text-center">{c}</span>
          <button type="button" onClick={() => adjust(setC, 1)} className="w-6 h-6 rounded-lg bg-[#F2EADB] cursor-pointer">+</button>
          <span>H₂O</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs font-extrabold text-center" dir="rtl">
        <div className="p-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8]">
          المتفاعلات: H = {leftH} | O = {leftO}
        </div>
        <div className="p-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8]">
          النواتج: H = {rightH} | O = {rightO}
        </div>
      </div>

      <p
        dir="rtl"
        className={`text-xs font-extrabold px-3 py-2 rounded-xl ${
          balanced ? "bg-[#146B5E]/12 text-[#146B5E]" : "bg-[#C44A20]/10 text-[#C44A20]"
        }`}
      >
        {balanced
          ? "ممتاز! المعادلة موزونة (تساوت ذرات كل عنصر وتحقق قانون بقاء الكتلة)."
          : "المعادلة غير موزونة بعد — اضبط المعاملات أمام الصيغ فقط دون تغيير الأعداد التحتية."}
      </p>
    </div>
  );
}

function HeatTransferSim() {
  const [tab, setTab] = useState<"conduction" | "convection">("conduction");
  const [time, setTime] = useState(50);
  const [heater, setHeater] = useState<"heater" | "freezer">("heater");
  const copperHeat = Math.min(185, Math.round(time * 1.9));
  const woodHeat = Math.min(45, Math.round(time * 0.42));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <ToggleChip active={tab === "conduction"} onClick={() => setTab("conduction")}>التوصيل (نحاس vs خشب)</ToggleChip>
        <ToggleChip active={tab === "convection"} onClick={() => setTab("convection")}>الحمل (مدفأة vs فريزر)</ToggleChip>
      </div>

      {tab === "conduction" ? (
        <>
          <svg viewBox="0 0 320 130" className="w-full h-36 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8]" aria-hidden="true">
            <rect x="20" y="25" width="40" height="80" rx="8" fill="#C44A20" opacity="0.2" stroke="#C44A20" strokeWidth="2" />
            <text x="40" y="68" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#C44A20">ماء دافئ</text>
            {/* Copper rod */}
            <rect x="65" y="38" width="210" height="16" rx="6" fill="#E4D9C8" />
            <rect x="65" y="38" width={copperHeat} height="16" rx="6" fill="#C44A20" opacity="0.85" />
            <text x="282" y="50" fontSize="10" fontWeight="bold" fill="#1F242B">نحاس</text>
            {/* Wood rod */}
            <rect x="65" y="76" width="210" height="16" rx="6" fill="#E4D9C8" />
            <rect x="65" y="76" width={woodHeat} height="16" rx="6" fill="#9A6B16" opacity="0.85" />
            <text x="282" y="88" fontSize="10" fontWeight="bold" fill="#1F242B">خشب</text>
          </svg>
          <label className="block space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-[#1F242B]">
              <span>مرور الوقت</span>
              <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[#C44A20]">{time} ثانية</span>
            </div>
            <input type="range" min={5} max={100} value={time} onChange={(e) => setTime(Number(e.target.value))} className="w-full accent-[#C44A20] cursor-pointer" />
          </label>
          <p className="text-xs font-bold px-3 py-2 rounded-xl bg-[#C44A20]/10 text-[#C44A20]">
            النحاس موصل جيد للحرارة فتسري الحرارة فيه بسرعة، بينما الخشب عازل رديء التوصيل.
          </p>
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <ToggleChip active={heater === "heater"} onClick={() => setHeater("heater")}>المدفأة أسفل الغرفة</ToggleChip>
            <ToggleChip active={heater === "freezer"} onClick={() => setHeater("freezer")}>الفريزر أعلى الثلاجة</ToggleChip>
          </div>
          <svg viewBox="0 0 320 140" className="w-full h-40 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8]" aria-hidden="true">
            <rect x="65" y="18" width="190" height="106" rx="12" fill="#FFFDF9" stroke="#B5A996" strokeWidth="2" />
            {heater === "heater" ? (
              <>
                <rect x="120" y="104" width="80" height="14" rx="4" fill="#C44A20" />
                <path d="M 160 96 L 160 36 M 152 44 L 160 36 L 168 44" fill="none" stroke="#C44A20" strokeWidth="3" />
                <path d="M 95 40 L 95 96 M 88 88 L 95 96 L 102 88" fill="none" stroke="#2457A7" strokeWidth="2.5" />
                <path d="M 225 40 L 225 96 M 218 88 L 225 96 L 232 88" fill="none" stroke="#2457A7" strokeWidth="2.5" />
              </>
            ) : (
              <>
                <rect x="115" y="24" width="90" height="16" rx="4" fill="#2457A7" />
                <path d="M 160 46 L 160 106 M 152 98 L 160 106 L 168 98" fill="none" stroke="#2457A7" strokeWidth="3" />
                <path d="M 95 104 L 95 46 M 88 54 L 95 46 L 102 54" fill="none" stroke="#C44A20" strokeWidth="2.5" />
                <path d="M 225 104 L 225 46 M 218 54 L 225 46 L 232 54" fill="none" stroke="#C44A20" strokeWidth="2.5" />
              </>
            )}
          </svg>
          <p className="text-xs font-bold px-3 py-2 rounded-xl bg-[#2457A7]/10 text-[#2457A7]">
            {heater === "heater"
              ? "الهواء الساخن أقل كثافة فيرتفع لأعلى، ويهبط محله الهواء البارد فتدفأ الغرفة كلها."
              : "الهواء البارد أكبر كثافة فيهبط لأسفل، ويصعد الهواء الدافئ لأعلى لتتوزع البرودة."}
          </p>
        </>
      )}
    </div>
  );
}

function PhotosynthesisSim() {
  const [light, setLight] = useState(70);
  const [temp, setTemp] = useState(22);
  // Rate rises with light, peaks around 20-25°C, drops above 35°C
  const tempFactor = temp <= 22 ? Math.max(0.15, temp / 22) : Math.max(0.1, 1 - (temp - 22) / 26);
  const rate = Math.round((light / 100) * tempFactor * 100);
  const bubbleCount = Math.max(0, Math.round(rate / 12));

  return (
    <div className="space-y-3">
      <svg viewBox="0 0 320 150" className="w-full h-44 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8]" aria-hidden="true">
        <circle cx="42" cy="36" r="16" fill="#F59E0B" opacity={Math.max(0.15, light / 100)} />
        <rect x="95" y="34" width="130" height="102" rx="14" fill="#2457A7" opacity="0.1" stroke="#2457A7" strokeWidth="2" />
        {/* Green leaf */}
        <ellipse cx="160" cy="108" rx="34" ry="13" fill="#146B5E" />
        {/* Oxygen bubbles */}
        {Array.from({ length: bubbleCount }, (_, i) => (
          <circle
            key={i}
            cx={135 + ((i * 19) % 52)}
            cy={92 - (i * 8) % 48}
            r={3 + (i % 2)}
            fill="#FFFDF9"
            stroke="#146B5E"
            strokeWidth="1.5"
          />
        ))}
      </svg>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block space-y-1">
          <div className="flex items-center justify-between text-xs font-bold text-[#1F242B]">
            <span>شدة الإضاءة</span>
            <span className="text-[#9A6B16]">{light}٪</span>
          </div>
          <input type="range" min={0} max={100} value={light} onChange={(e) => setLight(Number(e.target.value))} className="w-full accent-[#9A6B16] cursor-pointer" />
        </label>
        <label className="block space-y-1">
          <div className="flex items-center justify-between text-xs font-bold text-[#1F242B]">
            <span>درجة الحرارة</span>
            <span className="text-[#146B5E]" dir="ltr">{temp}°C</span>
          </div>
          <input type="range" min={2} max={45} value={temp} onChange={(e) => setTemp(Number(e.target.value))} className="w-full accent-[#146B5E] cursor-pointer" />
        </label>
      </div>
      <p className="text-xs font-bold px-3 py-2 rounded-xl bg-[#146B5E]/10 text-[#146B5E]">
        معدل انطلاق الأكسجين: {rate}٪ — يزداد البناء الضوئي بالضوء والحرارة المعتدلة (حوالي 20–25°C) ويضعف عند البرد الشديد أو الحرارة الزائدة.
      </p>
    </div>
  );
}

function ThermalSystemsSim() {
  const [sys, setSys] = useState<"open" | "closed" | "isolated">("closed");
  const [mass, setMass] = useState<"small" | "double">("small");
  const deltaT = mass === "small" ? 16 : 8;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <ToggleChip active={sys === "open"} onClick={() => setSys("open")}>نظام مفتوح</ToggleChip>
        <ToggleChip active={sys === "closed"} onClick={() => setSys("closed")}>نظام مغلق</ToggleChip>
        <ToggleChip active={sys === "isolated"} onClick={() => setSys("isolated")}>نظام معزول (ترمس)</ToggleChip>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-extrabold text-[#5C6370]">كتلة الماء لنفس كمية الحرارة:</span>
        <ToggleChip active={mass === "small"} onClick={() => setMass("small")}>كتلة صغيرة (100 جم)</ToggleChip>
        <ToggleChip active={mass === "double"} onClick={() => setMass("double")}>كتلة مضاعفة (200 جم)</ToggleChip>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-bold">
        <div className="p-3.5 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] space-y-1">
          <div className="text-[#2457A7] font-extrabold">
            {sys === "open" ? "النظام المفتوح" : sys === "closed" ? "النظام المغلق" : "النظام المعزول"}
          </div>
          <p className="text-[#1F242B]">
            {sys === "open"
              ? "يسمح بتبادل المادة والطاقة مع الوسط المحيط (مثل كوب ماء مكشوف)."
              : sys === "closed"
                ? "يسمح بتبادل الطاقة فقط ولا يسمح بتبادل المادة (مثل الترمومتر أو زجاجة مغلقة)."
                : "لا يسمح بتبادل المادة ولا الطاقة مع الوسط المحيط (مثل الترمس المثالي)."}
          </p>
        </div>
        <div className="p-3.5 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] space-y-1">
          <div className="text-[#C44A20] font-extrabold">أثر الكتلة على تغير الحرارة</div>
          <p className="text-[#1F242B]">
            الارتفاع المتوقع في درجة الحرارة: <span className="text-[#146B5E] font-extrabold" dir="ltr">+{deltaT}°C</span>
          </p>
          <p className="text-[#5C6370]">بزيادة الكتلة تتوزع الطاقة على جسيمات أكثر فيقل الارتفاع في الحرارة.</p>
        </div>
      </div>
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
      {sim.type === "light-reflect" && <LightReflectSim />}
      {sim.type === "lens-focus" && <LensFocusSim />}
      {sim.type === "wind-car" && <WindCarSim />}
      {sim.type === "rubber-band" && <RubberBandSim />}
      {sim.type === "soil-water" && <SoilWaterSim />}
      {sim.type === "tectonic-plates" && <TectonicPlatesSim />}
      {sim.type === "equation-balance" && <EquationBalanceSim />}
      {sim.type === "heat-transfer" && <HeatTransferSim />}
      {sim.type === "photosynthesis" && <PhotosynthesisSim />}
      {sim.type === "thermal-systems" && <ThermalSystemsSim />}
    </section>
  );
}
