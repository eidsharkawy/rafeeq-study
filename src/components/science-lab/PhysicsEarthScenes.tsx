"use client";
import { Thermometer, Wind } from "lucide-react";

import React, { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { computeSledGlide } from "@/lib/science-lab-workbench";
import {
  LabDragGhost,
  LabDropZone,
  LabObservationBanner,
  LabShelfItem,
  useLabDrag,
  useLabSounds,
} from "./LabDragKit";

function playPluckAudio(strength: number, enabled: boolean) {
  if (!enabled || typeof window === "undefined") return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(160 + strength * 12, now);
    gain.gain.setValueAtTime(0.01 + strength * 0.018, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.46);
    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // ignore audio fallback
  }
}

// ------------------------------------------------------------------ 1. ShadowScene
export function ShadowScene() {
  const play = useLabSounds();
  const [angle, setAngle] = useState(45);
  const [opaque, setOpaque] = useState(true);
  const draggingSun = useRef(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "obj_slot") {
        setOpaque(item === "opaque");
      }
    },
    onTap: (item) => {
      if (item === "opaque") setOpaque(true);
      if (item === "clear") setOpaque(false);
    },
  });

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!draggingSun.current || !svgRef.current) return;
      const rect = svgRef.current.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 320;
      const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 155;
      const dx = Math.max(8, 160 - x);
      const dy = Math.max(12, 125 - y);
      const deg = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);
      setAngle(Math.max(15, Math.min(85, deg)));
    };
    const up = () => {
      draggingSun.current = false;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

  const rad = (angle * Math.PI) / 180;
  const sunX = 160 - Math.cos(rad) * 108;
  const sunY = 125 - Math.sin(rad) * 95;
  const shadowLen = Math.round(Math.min(130, 56 / Math.tan(rad)));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <LabShelfItem id="opaque" label="كوب معتم (لا ينفذ الضوء)" icon="🥤" color="#1F242B" used={opaque} onStartDrag={startDrag} />
        <LabShelfItem id="clear" label="كوب زجاج شفاف" icon="🥛" color="#2457A7" used={!opaque} onStartDrag={startDrag} />
      </div>

      <LabDropZone
        zoneId="obj_slot"
        active={Boolean(drag)}
        isOver={drag?.overZoneId === "obj_slot"}
        registerZone={registerZone}
        label={`ارتفاع مصدر الضوء: ${angle}° — اسحب الشمس في السماء مباشرة!`}
      >
        <svg
          ref={svgRef}
          viewBox="0 0 320 155"
          className="w-full h-44 touch-none select-none cursor-grab active:cursor-grabbing"
          onPointerDown={() => {
            draggingSun.current = true;
            play("tap");
          }}
        >
          <line x1="20" y1="125" x2="300" y2="125" stroke="#B5A996" strokeWidth="2.5" />
          <line x1={sunX} y1={sunY} x2="160" y2="70" stroke="#F59E0B" strokeWidth="1.5" strokeDasharray="4 4" />
          <rect
            x="148"
            y="70"
            width="24"
            height="55"
            rx="4"
            fill={opaque ? "#1F242B" : "#DBEAFE"}
            opacity={opaque ? 1 : 0.45}
            stroke="#2457A7"
            strokeWidth={opaque ? 0 : 2}
          />
          {opaque ? (
            <line x1="160" y1="125" x2={160 + shadowLen} y2="125" stroke="#5C6370" strokeWidth="7" strokeLinecap="round" opacity="0.7" />
          ) : (
            <line x1="160" y1="125" x2={160 + shadowLen} y2="125" stroke="#FDE68A" strokeWidth="5" strokeLinecap="round" opacity="0.6" />
          )}
          <circle cx={sunX} cy={sunY} r="15" fill="#F59E0B" stroke="#D97706" strokeWidth="2" />
          <text x={sunX} y={sunY + 4} textAnchor="middle" fontSize="11">☀️</text>
        </svg>
      </LabDropZone>

      <LabObservationBanner
        tone={opaque ? "success" : "info"}
        text={
          !opaque
            ? "الزجاج الشفاف ينفذ الضوء من خلاله فلا يتكوّن ظل واضح."
            : angle <= 30
              ? "الضوء منخفض ← يتكوّن ظل طويل جداً في الجهة المقابلة!"
              : angle >= 70
                ? "الضوء مرتفع عمودياً ← الظل قصير جداً أسفل الجسم!"
                : "زاوية متوسطة ← ظل متوسط الطول في اتجاه معاكس لمصدر الضوء."
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 2. SundialScene
export function SundialScene() {
  const play = useLabSounds();
  const [hasPencil, setHasPencil] = useState(false);
  const [hour, setHour] = useState(10); // 8..16
  const draggingSun = useRef(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "dial_center" && item === "pencil") {
        setHasPencil(true);
        play("complete");
      }
    },
    onTap: (item) => {
      if (item === "pencil") {
        setHasPencil(true);
        play("complete");
      }
    },
  });

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!draggingSun.current || !svgRef.current) return;
      const rect = svgRef.current.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 320;
      const clampedX = Math.max(40, Math.min(280, x));
      const h = Math.round(8 + ((280 - clampedX) / 240) * 8);
      setHour(Math.max(8, Math.min(16, h)));
    };
    const up = () => {
      draggingSun.current = false;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

  const t = (hour - 8) / 8; // 0 (east right) -> 1 (west left)
  const sunX = 280 - t * 240;
  const sunY = 65 - Math.sin(t * Math.PI) * 44;
  const shadowDeg = -75 + t * 150;
  const shadowRad = (shadowDeg * Math.PI) / 180;
  const shadowLen = 36 + Math.abs(hour - 12) * 5;
  const sx = 160 + Math.sin(shadowRad) * shadowLen;
  const sy = 112 - Math.cos(shadowRad) * shadowLen * 0.48;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <LabShelfItem id="pencil" label="قلم رصاص" icon="✏️" color="#9A6B16" used={hasPencil} onStartDrag={startDrag} />
        <span className="px-3 py-1.5 rounded-xl bg-[#F2EADB] text-xs font-extrabold text-[#1F242B]">
          🧭 البوصلة: الشمال للأعلى | الوقت: {hour <= 12 ? `${hour} صباحاً` : `${hour - 12} عصراً`}
        </span>
      </div>

      <LabDropZone
        zoneId="dial_center"
        active={Boolean(drag && drag.id === "pencil")}
        isOver={drag?.overZoneId === "dial_center"}
        registerZone={registerZone}
        label={hasPencil ? "اسحب الشمس في القوس السماوي لتغيير الساعة" : "اسحب قلم الرصاص فوق الصلصال في المنتصف"}
      >
        <svg
          ref={svgRef}
          viewBox="0 0 320 155"
          className="w-full h-44 touch-none select-none cursor-grab active:cursor-grabbing"
          onPointerDown={() => {
            if (!hasPencil) return;
            draggingSun.current = true;
            play("tap");
          }}
        >
          {/* Sky arc & Sun */}
          <path d="M 40 65 Q 160 -20 280 65" fill="none" stroke="#F59E0B" strokeDasharray="4 4" strokeWidth="1.5" />
          <circle cx={sunX} cy={sunY} r="13" fill="#F59E0B" />
          {/* Sundial plate */}
          <ellipse cx="160" cy="112" rx="95" ry="30" fill="#FFFDF9" stroke="#B5A996" strokeWidth="2.5" />
          <text x="160" y="90" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#2457A7">12 ظ (شمال)</text>
          <text x="235" y="116" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#5C6370">شرق</text>
          <text x="85" y="116" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#5C6370">غرب</text>
          {/* Clay */}
          <ellipse cx="160" cy="112" rx="12" ry="6" fill="#C44A20" />
          {hasPencil && (
            <>
              <line x1="160" y1="112" x2={sx} y2={sy} stroke="#1F242B" strokeWidth="4" strokeLinecap="round" opacity="0.5" />
              <line x1="160" y1="112" x2="160" y2="72" stroke="#F59E0B" strokeWidth="5" strokeLinecap="round" />
            </>
          )}
        </svg>
      </LabDropZone>

      <LabObservationBanner
        tone={hasPencil ? "success" : "info"}
        text={
          hasPencil
            ? `عند الساعة ${hour <= 12 ? `${hour} ص` : `${hour - 12} م`} يشير ظل القلم إلى علامة الساعة؛ ومع دوران الأرض يتغير طول الظل واتجاهه بانتظام!`
            : "اسحب القلم أولاً وثبته في قطعة الصلصال بمنتصف الطبق الورقي."
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 3. SunShadeScene
export function SunShadeScene() {
  const play = useLabSounds();
  const [sunItems, setSunItems] = useState<{ towel: boolean; thermo: boolean }>({ towel: false, thermo: false });
  const [shadeItems, setShadeItems] = useState<{ towel: boolean; thermo: boolean }>({ towel: false, thermo: false });

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "sun_zone") {
        if (item === "towel1") setSunItems((s) => ({ ...s, towel: true }));
        if (item === "thermo") setSunItems((s) => ({ ...s, thermo: true }));
      } else if (zone === "shade_zone") {
        if (item === "towel2") setShadeItems((s) => ({ ...s, towel: true }));
        if (item === "thermo") setShadeItems((s) => ({ ...s, thermo: true }));
      }
      play("correct");
    },
    onTap: (item) => {
      if (item === "towel1") setSunItems((s) => ({ ...s, towel: true }));
      if (item === "towel2") setShadeItems((s) => ({ ...s, towel: true }));
      if (item === "thermo") {
        setSunItems((s) => ({ ...s, thermo: true }));
        setShadeItems((s) => ({ ...s, thermo: true }));
      }
    },
  });

  const bothReady = sunItems.towel && shadeItems.towel && (sunItems.thermo || shadeItems.thermo);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <LabShelfItem id="towel1" label="منديل مبلل 1" icon="🧻" color="#C44A20" used={sunItems.towel} onStartDrag={startDrag} />
        <LabShelfItem id="towel2" label="منديل مبلل 2" icon="🧻" color="#146B5E" used={shadeItems.towel} onStartDrag={startDrag} />
        <LabShelfItem id="thermo" label="ترمومتر قياس الحرارة" icon="🌡️" color="#2457A7" used={sunItems.thermo || shadeItems.thermo} onStartDrag={startDrag} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <LabDropZone
          zoneId="sun_zone"
          active={Boolean(drag)}
          isOver={drag?.overZoneId === "sun_zone"}
          registerZone={registerZone}
          label="☀️ مكان مشمس مباشر"
          hint="اسحب منديل 1 والترمومتر هنا"
          className="bg-[#FEF3C7]/45"
        >
          <div className="h-28 flex flex-col items-center justify-center gap-1.5">
            <div className="text-2xl">☀️ {sunItems.towel ? "🧻💨" : ""} {sunItems.thermo ? "🌡️ 37°C" : ""}</div>
            <div className="text-xs font-extrabold text-[#C44A20]">
              {sunItems.towel ? "الرطوبة انخفضت إلى 20٪ (جفّ بسرعة)" : "اسحب منديلاً مبللاً"}
            </div>
          </div>
        </LabDropZone>

        <LabDropZone
          zoneId="shade_zone"
          active={Boolean(drag)}
          isOver={drag?.overZoneId === "shade_zone"}
          registerZone={registerZone}
          label="🌳 مكان مظلل بارد"
          hint="اسحب منديل 2 والترمومتر هنا"
          className="bg-[#DBEAFE]/35"
        >
          <div className="h-28 flex flex-col items-center justify-center gap-1.5">
            <div className="text-2xl">🌳 {shadeItems.towel ? "🧻💧" : ""} {shadeItems.thermo ? "🌡️ 23°C" : ""}</div>
            <div className="text-xs font-extrabold text-[#146B5E]">
              {shadeItems.towel ? "الرطوبة 78٪ (ما زال رطباً)" : "اسحب منديلاً مبللاً"}
            </div>
          </div>
        </LabDropZone>
      </div>

      <LabObservationBanner
        tone={bothReady ? "success" : "info"}
        text={
          bothReady
            ? "طاقة الشمس رفعت الحرارة إلى 37°C فتبخّر الماء بسرعة، بينما ظلّ المكان المظلل أبرد (23°C) وأكثر احتفاظاً بالرطوبة!"
            : "اسحب المناديل المبللة والترمومتر إلى المنطقتين المشمسة والمظللة للمقارنة."
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 4. LightReflectScene
export function LightReflectScene() {
  const play = useLabSounds();
  const [surface, setSurface] = useState<"smooth" | "rough">("smooth");
  const [angle, setAngle] = useState(45);
  const draggingLight = useRef(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "surface_slot") {
        setSurface(item === "mirror" ? "smooth" : "rough");
      }
    },
    onTap: (item) => {
      setSurface(item === "mirror" ? "smooth" : "rough");
    },
  });

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!draggingLight.current || !svgRef.current) return;
      const rect = svgRef.current.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 320;
      const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 155;
      const dx = Math.max(12, 160 - x);
      const dy = Math.max(12, 122 - y);
      const deg = Math.round((Math.atan2(dx, dy) * 180) / Math.PI);
      setAngle(Math.max(18, Math.min(72, deg)));
    };
    const up = () => {
      draggingLight.current = false;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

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
        <LabShelfItem id="mirror" label="مرآة ملساء لامعة" icon="🪞" color="#2457A7" used={surface === "smooth"} onStartDrag={startDrag} />
        <LabShelfItem id="wood" label="سطح خشب خشن" icon="🪵" color="#9A6B16" used={surface === "rough"} onStartDrag={startDrag} />
      </div>

      <LabDropZone
        zoneId="surface_slot"
        active={Boolean(drag)}
        isOver={drag?.overZoneId === "surface_slot"}
        registerZone={registerZone}
        label={`زاوية السقوط = ${angle}° — اسحب الكشاف الأحمر بيدك!`}
      >
        <svg
          ref={svgRef}
          viewBox="0 0 320 155"
          className="w-full h-44 touch-none select-none cursor-grab active:cursor-grabbing"
          onPointerDown={() => {
            draggingLight.current = true;
            play("tap");
          }}
        >
          {surface === "smooth" ? (
            <line x1="40" y1={hitY} x2="280" y2={hitY} stroke="#2457A7" strokeWidth="6" strokeLinecap="round" />
          ) : (
            <path
              d="M 40 122 L 55 117 L 70 124 L 85 116 L 100 123 L 115 117 L 130 124 L 145 117 L 160 122 L 175 116 L 190 124 L 205 117 L 220 123 L 235 117 L 250 124 L 265 118 L 280 122"
              fill="none"
              stroke="#9A6B16"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
          )}
          <line x1={hitX} y1="22" x2={hitX} y2={hitY} stroke="#B5A996" strokeWidth="1.5" strokeDasharray="4 4" />
          <line x1={srcX} y1={srcY} x2={hitX} y2={hitY} stroke="#F59E0B" strokeWidth="4" strokeLinecap="round" />
          <circle cx={srcX} cy={srcY} r="11" fill="#C44A20" />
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
      </LabDropZone>

      <LabObservationBanner
        tone={surface === "smooth" ? "success" : "warn"}
        text={
          surface === "smooth"
            ? `انعكاس منتظم: زاوية السقوط (${angle}°) تساوي زاوية الانعكاس (${angle}°) فتظهر بقعة ضوئية واضحة!`
            : "انعكاس غير منتظم: السطح الخشن يشتت الأشعة المرتدة في كل الاتجاهات."
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 5. LensFocusScene
export function LensFocusScene() {
  const play = useLabSounds();
  const [lensX, setLensX] = useState(145);
  const draggingLens = useRef(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!draggingLens.current || !svgRef.current) return;
      const rect = svgRef.current.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 320;
      setLensX(Math.max(92, Math.min(240, Math.round(x))));
    };
    const up = () => {
      draggingLens.current = false;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

  const paperX = 275;
  const distFromFocus = Math.abs(lensX - 170);
  const spotRadius = 3.5 + distFromFocus * 0.36;
  const intensity = Math.round(Math.max(22, 100 - distFromFocus * 1.1));
  const focused = intensity >= 92;

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-[#FFFDF9] border border-[#E4D9C8] p-2">
        <div className="text-xs font-extrabold text-center text-[#2457A7] mb-1">
          اسحب العدسة الزرقاء يميناً ويساراً بالماوس (تركيز الضوء: {intensity}٪)
        </div>
        <svg
          ref={svgRef}
          viewBox="0 0 320 150"
          className="w-full h-40 touch-none select-none cursor-ew-resize"
          onPointerDown={() => {
            draggingLens.current = true;
            play("tap");
          }}
        >
          <rect x="18" y="50" width="28" height="50" rx="6" fill="#1F242B" />
          <line x1="46" y1="54" x2={lensX} y2="54" stroke="#F59E0B" strokeWidth="2.5" />
          <line x1="46" y1="75" x2={lensX} y2="75" stroke="#F59E0B" strokeWidth="2.5" />
          <line x1="46" y1="96" x2={lensX} y2="96" stroke="#F59E0B" strokeWidth="2.5" />
          <ellipse cx={lensX} cy="75" rx="10" ry="36" fill="#2457A7" opacity="0.32" stroke="#2457A7" strokeWidth="2.5" />
          <line x1={lensX} y1="54" x2={paperX} y2={75 - spotRadius * 0.7} stroke="#F59E0B" strokeWidth="2.5" />
          <line x1={lensX} y1="75" x2={paperX} y2="75" stroke="#F59E0B" strokeWidth="2.5" />
          <line x1={lensX} y1="96" x2={paperX} y2={75 + spotRadius * 0.7} stroke="#F59E0B" strokeWidth="2.5" />
          <rect x={paperX} y="25" width="12" height="100" rx="4" fill="#FFFDF9" stroke="#B5A996" strokeWidth="2" />
          <circle cx={paperX} cy="75" r={spotRadius} fill="#F59E0B" opacity={intensity / 105} />
        </svg>
      </div>

      <LabObservationBanner
        tone={focused ? "success" : "info"}
        text={
          focused
            ? "بؤرة مثالية! جمّعت العدسة المحدبة الأشعة في أصغر نقطة بأعلى سطوع وتركيز."
            : "حرّك العدسة حتى تتلاقى الأشعة الثلاثة في نقطة صغيرة ساطعة على الورقة."
        }
      />
    </div>
  );
}

// ------------------------------------------------------------------ 6. SoundWaveScene
export function SoundWaveScene() {
  const { soundMuted } = useApp();
  const [pull, setPull] = useState(0);
  const [vibrating, setVibrating] = useState(false);
  const [lastStrength, setLastStrength] = useState(5);
  const pulling = useRef(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!pulling.current || !svgRef.current) return;
      const rect = svgRef.current.getBoundingClientRect();
      const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 150;
      setPull(Math.max(4, Math.min(42, Math.round(y - 75))));
    };
    const up = () => {
      if (!pulling.current) return;
      pulling.current = false;
      const strength = Math.max(1, Math.min(10, Math.round((pull / 42) * 10)));
      setLastStrength(strength);
      setPull(0);
      setVibrating(true);
      playPluckAudio(strength, !soundMuted);
      setTimeout(() => setVibrating(false), 900);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [pull, soundMuted]);

  const tipY = 75 + pull;
  const amp = 6 + lastStrength * 3.5;

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-[#FFFDF9] border border-[#E4D9C8] p-2">
        <div className="text-xs font-extrabold text-center text-[#7A4FB5] mb-1">
          اسحب طرف المسطرة لأسفل بالماوس ثم افلتها!
        </div>
        <svg
          ref={svgRef}
          viewBox="0 0 320 150"
          className="w-full h-40 touch-none select-none cursor-ns-resize"
          onPointerDown={() => {
            pulling.current = true;
          }}
        >
          {/* Desk edge */}
          <rect x="20" y="78" width="120" height="58" rx="6" fill="#D6C5B0" stroke="#9A6B16" strokeWidth="2" />
          {/* Rice grains */}
          {[70, 92, 112].map((cx, idx) => (
            <circle
              key={cx}
              cx={cx}
              cy={vibrating ? 62 - lastStrength * 1.4 - (idx % 2) * 5 : 74}
              r="3.5"
              fill="#FFFDF9"
              stroke="#B45309"
              strokeWidth="1.5"
            />
          ))}
          {/* Flexible ruler */}
          <path
            d={`M 90 75 Q 170 75 248 ${tipY}`}
            fill="none"
            stroke="#2457A7"
            strokeWidth="8"
            strokeLinecap="round"
          >
            {vibrating && (
              <animate
                attributeName="d"
                values={`M 90 75 Q 170 75 248 ${75 - lastStrength * 3};M 90 75 Q 170 75 248 ${75 + lastStrength * 3};M 90 75 Q 170 75 248 75`}
                dur="0.18s"
                repeatCount="5"
              />
            )}
          </path>
          {/* Sound wave */}
          <path
            d={`M 255 75 Q 272 ${75 - amp}, 288 75 T 315 75`}
            fill="none"
            stroke="#7A4FB5"
            strokeWidth="3"
            opacity={vibrating ? 1 : 0.25}
          />
        </svg>
      </div>

      <LabObservationBanner
        tone={vibrating ? "success" : "info"}
        text={
          vibrating
            ? `اهتزاز بقوة ${lastStrength}/10 ← كلما زاد سحب المسطرة زادت سعة الاهتزاز وقفزت الحبوب أعلى وارتفع الصوت!`
            : "اضغط واسحب الطرف الحر للمسطرة لأسفل ثم اتركه لتسمع وتشاهد الصوت."
        }
      />
    </div>
  );
}

// ------------------------------------------------------------------ 7. StringPhoneScene
export function StringPhoneScene() {
  const play = useLabSounds();
  const [cup2X, setCup2X] = useState(190); // 190 (slack) -> 270 (taut)
  const [speaking, setSpeaking] = useState(false);
  const draggingCup = useRef(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!draggingCup.current || !svgRef.current) return;
      const rect = svgRef.current.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 320;
      setCup2X(Math.max(150, Math.min(276, Math.round(x))));
    };
    const up = () => {
      draggingCup.current = false;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

  const taut = cup2X >= 252;

  const triggerSpeak = () => {
    setSpeaking(true);
    play(taut ? "complete" : "wrong");
    setTimeout(() => setSpeaking(false), 1200);
  };

  const sag = Math.max(0, (270 - cup2X) * 0.45);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-extrabold text-[#1F242B]">
          حالة الخيط: {taut ? "مشدود جيداً ✓" : "مرتخي (اسحب الكوب الأيمن لليمين لشد الخيط)"}
        </span>
        <button
          type="button"
          onClick={triggerSpeak}
          className="tactile-btn tactile-btn-primary px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer"
        >
          🗣️ تكلّم في الكوب الأيسر
        </button>
      </div>

      <svg
        ref={svgRef}
        viewBox="0 0 320 130"
        className="w-full h-36 rounded-2xl bg-[#FFFDF9] border border-[#E4D9C8] touch-none select-none cursor-ew-resize"
        onPointerDown={() => {
          draggingCup.current = true;
          play("tap");
        }}
      >
        {/* Left cup */}
        <polygon points="34,42 64,48 64,82 34,88" fill="#FDE68A" stroke="#9A6B16" strokeWidth="2.5" />
        {/* Cotton string */}
        <path
          d={`M 64 65 Q ${(64 + cup2X) / 2} ${65 + sag} ${cup2X} 65`}
          fill="none"
          stroke={taut ? "#146B5E" : "#94A3B8"}
          strokeWidth="3"
        />
        {speaking && taut && (
          <circle cx="64" cy="65" r="6" fill="#2457A7">
            <animate attributeName="cx" values={`64;${cup2X}`} dur="0.9s" />
          </circle>
        )}
        {speaking && !taut && (
          <circle cx="90" cy={65 + sag * 0.4} r="5" fill="#C93B3B" opacity="0.6" />
        )}
        {/* Right draggable cup */}
        <polygon
          points={`${cup2X + 30},42 ${cup2X},48 ${cup2X},82 ${cup2X + 30},88`}
          fill={taut ? "#BBF7D0" : "#FECACA"}
          stroke="#146B5E"
          strokeWidth="2.5"
        />
      </svg>

      <LabObservationBanner
        tone={taut ? "success" : "warn"}
        text={
          taut
            ? "انتقلت الاهتزازات عبر الخيط القطني المشدود بوضوح إلى الكوب الثاني لأن المواد الصلبة تنقل الصوت!"
            : "الخيط المرتخي لا ينقل الاهتزاز جيداً — اسحب الكوب الأيمن بعيداً لشد الخيط تماماً ثم اضغط «تكلّم»."
        }
      />
    </div>
  );
}

// ------------------------------------------------------------------ 8. WindCarScene
export function WindCarScene() {
  const play = useLabSounds();
  const [sail, setSail] = useState<"none" | "small" | "large">("none");
  const [wind, setWind] = useState<"off" | "weak" | "medium" | "strong">("off");

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "car_slot") {
        if (item === "small_sail") setSail("small");
        if (item === "large_sail") setSail("large");
      }
    },
    onTap: (item) => {
      if (item === "small_sail") setSail("small");
      if (item === "large_sail") setSail("large");
    },
  });

  const sailFactor = sail === "none" ? 0 : sail === "small" ? 1 : 2.1;
  const windFactor = wind === "off" ? 0 : wind === "weak" ? 1 : wind === "medium" ? 1.6 : 2.2;
  const cm = Math.round(sailFactor * windFactor * 22);
  const carX = Math.min(248, 52 + cm * 1.85);
  const sailH = sail === "small" ? 26 : 46;

  useEffect(() => {
    if (cm >= 70) play("complete");
  }, [cm, play]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <div className="flex flex-wrap gap-2">
          <LabShelfItem id="small_sail" label="شراع صغير" icon="🚩" color="#2457A7" used={sail === "small"} onStartDrag={startDrag} />
          <LabShelfItem id="large_sail" label="شراع كبير" icon="⛵" color="#146B5E" used={sail === "large"} onStartDrag={startDrag} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {([
            ["off", "توقف"],
            ["weak", "رياح ضعيفة"],
            ["medium", "رياح متوسطة"],
            ["strong", "رياح قوية"],
          ] as const).map(([val, label]) => (
            <button
              key={val}
              type="button"
              disabled={sail === "none"}
              onClick={() => {
                play("tap");
                setWind(val);
              }}
              className={`px-3 py-1.5 rounded-xl border text-xs font-extrabold cursor-pointer disabled:opacity-40 ${
                wind === val ? "bg-[#2457A7] border-[#2457A7] text-[#FFFDF9]" : "bg-[#FFFDF9] border-[#E4D9C8]"
              }`}
            >
              💨 {label}
            </button>
          ))}
        </div>
      </div>

      <LabDropZone
        zoneId="car_slot"
        active={Boolean(drag)}
        isOver={drag?.overZoneId === "car_slot"}
        registerZone={registerZone}
        label={sail === "none" ? "اسحب شراعاً فوق السيارة أولاً" : `المسافة المقطوعة: ${cm} سم`}
      >
        <svg viewBox="0 0 320 135" className="w-full h-36" aria-hidden="true">
          <line x1="25" y1="108" x2="295" y2="108" stroke="#B5A996" strokeWidth="2.5" />
          {wind !== "off" && (
            <g stroke="#2457A7" strokeWidth="2.5" fill="none">
              <path d="M 14 60 L 42 60" />
              {wind !== "weak" && <path d="M 14 75 L 48 75" />}
              {wind === "strong" && <path d="M 14 90 L 52 90" />}
            </g>
          )}
          <g style={{ transform: `translateX(${carX - 52}px)`, transition: "transform 650ms ease-out" }}>
            <rect x="52" y="86" width="42" height="14" rx="5" fill="#C44A20" />
            <circle cx="62" cy="103" r="5" fill="#1F242B" />
            <circle cx="84" cy="103" r="5" fill="#1F242B" />
            {sail !== "none" && (
              <>
                <line x1="73" y1="86" x2="73" y2={86 - sailH} stroke="#1F242B" strokeWidth="2.5" />
                <polygon points={`74,${86 - sailH} 94,80 74,80`} fill="#146B5E" opacity="0.9" />
              </>
            )}
          </g>
        </svg>
      </LabDropZone>

      <LabObservationBanner
        tone={cm > 0 ? "success" : "info"}
        text={
          sail === "none"
            ? "اسحب الشراع الصغير أو الكبير وضعه فوق السيارة الشراعية، ثم جرّب سرعات الرياح!"
            : `انطلقت السيارة مسافة ${cm} سم! الشراع الأكبر يلتقط هواءً أكثر فتزداد قوة الدفع.`
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 9. RubberBandScene
export function RubberBandScene() {
  const play = useLabSounds();
  const [bands, setBands] = useState(1);
  const [pullBack, setPullBack] = useState(0); // 0..8
  const [launchedCm, setLaunchedCm] = useState(0);
  const draggingCar = useRef(false);
  const [isDraggingCar, setIsDraggingCar] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "peg" && item === "band") {
        setBands((b) => Math.min(3, b + 1));
      }
    },
    onTap: (item) => {
      if (item === "band") setBands((b) => Math.min(3, b + 1));
    },
  });

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!draggingCar.current || !svgRef.current) return;
      const rect = svgRef.current.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 320;
      const stretch = Math.max(1, Math.min(8, Math.round((120 - x) / 10)));
      setPullBack(stretch);
      setLaunchedCm(0);
    };
    const up = () => {
      if (!draggingCar.current) return;
      draggingCar.current = false;
      setIsDraggingCar(false);
      if (pullBack > 0) {
        const cm = Math.round(bands * pullBack * 11);
        setLaunchedCm(cm);
        setPullBack(0);
        play("complete");
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [bands, pullBack, play]);

  const carX = pullBack > 0 ? 96 - pullBack * 6 : Math.min(255, 96 + launchedCm * 0.6);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <LabShelfItem id="band" label={`أضف شريط مطاطي (الحالي: ${bands})`} icon="➰" color="#9A6B16" onStartDrag={startDrag} />
        <button
          type="button"
          onClick={() => {
            setBands(1);
            setLaunchedCm(0);
          }}
          className="px-3 py-1.5 rounded-xl bg-[#F2EADB] text-xs font-extrabold cursor-pointer"
        >
          شريط واحد فقط
        </button>
      </div>

      <LabDropZone
        zoneId="peg"
        active={Boolean(drag)}
        isOver={drag?.overZoneId === "peg"}
        registerZone={registerZone}
        label="اسحب السيارة لليسار لشد الشريط المطاطي ثم اتركها تنطلق!"
      >
        <svg
          ref={svgRef}
          viewBox="0 0 320 130"
          className="w-full h-36 touch-none select-none cursor-ew-resize"
          onPointerDown={() => {
            draggingCar.current = true;
            setIsDraggingCar(true);
            play("tap");
          }}
        >
          <line x1="25" y1="102" x2="295" y2="102" stroke="#B5A996" strokeWidth="2.5" />
          <rect x="26" y="62" width="12" height="40" rx="3" fill="#1F242B" />
          {Array.from({ length: bands }, (_, idx) => (
            <line
              key={idx}
              x1="38"
              y1={72 + idx * 8}
              x2={pullBack > 0 ? carX : 54}
              y2="82"
              stroke="#9A6B16"
              strokeWidth="2.5"
              strokeDasharray="4 2"
            />
          ))}
          <g style={{ transform: `translateX(${carX - 96}px)`, transition: isDraggingCar ? "none" : "transform 500ms ease-out" }}>
            <rect x="96" y="74" width="40" height="18" rx="5" fill="#7A4FB5" />
            <circle cx="106" cy="96" r="5" fill="#1F242B" />
            <circle cx="126" cy="96" r="5" fill="#1F242B" />
          </g>
        </svg>
      </LabDropZone>

      <LabObservationBanner
        tone={launchedCm > 0 ? "success" : "info"}
        text={
          launchedCm > 0
            ? `انطلقت السيارة مسافة ${launchedCm} سم باستخدام ${bands} أشرطة! كلما زاد الشد وعدد الأشرطة زادت طاقة الوضع المرونية.`
            : "أضف أشرطة مطاطية للوتد، ثم اسحب السيارة للخلف وأطلقها."
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 10. WetSandSledScene
export function WetSandSledScene() {
  const play = useLabSounds();
  const [hasStatue, setHasStatue] = useState(false);
  const [isWetSand, setIsWetSand] = useState(false);
  const [pullForce, setPullForce] = useState(75);

  const glide = computeSledGlide({ hasStatue, isWetSand, pullForce });

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "tray") {
        if (item === "statue") setHasStatue(true);
        if (item === "water") {
          setIsWetSand(true);
          play("complete");
        }
      }
    },
    onTap: (item) => {
      if (item === "statue") setHasStatue(true);
      if (item === "water") {
        setIsWetSand(true);
        play("complete");
      }
    },
  });

  const sledX = 50 + Math.round(glide.distanceCm * 1.95);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <LabShelfItem id="statue" label="مكعب / تمثال ثقيل" icon="🗿" color="#9A6B16" used={hasStatue} onStartDrag={startDrag} />
        <LabShelfItem id="water" label="رشاش ماء لترطيب الرمل" icon="🚿" color="#2457A7" used={isWetSand} onStartDrag={startDrag} />
      </div>

      <LabDropZone
        zoneId="tray"
        active={Boolean(drag)}
        isOver={drag?.overZoneId === "tray"}
        registerZone={registerZone}
        label={`المسافة المقطوعة على الرمل: ${glide.distanceCm} سم`}
        hint="اسحب التمثال والماء هنا"
      >
        <svg viewBox="0 0 320 135" className="w-full h-36" aria-hidden="true">
          <rect x="20" y="96" width="280" height="24" rx="6" fill={isWetSand ? "#B48A5A" : "#E9D8A6"} stroke="#9A6B16" strokeWidth="2" />
          {/* Dry sand pile ahead of sled */}
          {hasStatue && !isWetSand && (
            <polygon points={`${sledX + 46},96 ${sledX + 58},84 ${sledX + 70},96`} fill="#D97706" opacity="0.85" />
          )}
          <g style={{ transform: `translateX(${sledX - 50}px)`, transition: "transform 400ms ease-out" }}>
            <rect x="50" y="88" width="46" height="8" rx="3" fill="#78350F" />
            {hasStatue && (
              <rect x="58" y="54" width="30" height="34" rx="5" fill="#9A6B16" stroke="#78350F" strokeWidth="2" />
            )}
            <line x1="96" y1="92" x2="128" y2="92" stroke="#1F242B" strokeWidth="2.5" strokeDasharray="3 2" />
          </g>
        </svg>
      </LabDropZone>

      <label className="block space-y-1">
        <div className="flex justify-between text-xs font-extrabold text-[#1F242B]">
          <span>قوة السحب بالحبل</span>
          <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[#9A6B16]">{pullForce}٪</span>
        </div>
        <input type="range" min={10} max={100} value={pullForce} onChange={(e) => setPullForce(Number(e.target.value))} className="w-full accent-[#9A6B16] cursor-pointer" />
      </label>

      <LabObservationBanner tone={isWetSand && hasStatue ? "success" : "warn"} text={glide.frictionLabel} />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 11. TempStateScene
export function TempStateScene() {
  const play = useLabSounds();
  const [hasIce, setHasIce] = useState(false);
  const [temp, setTemp] = useState(-8);

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "beaker") {
        if (item === "ice") {
          setHasIce(true);
          setTemp(-8);
        }
        if (item === "heater") {
          setTemp((t) => Math.min(115, t + 45));
          play("correct");
        }
        if (item === "cooler") {
          setTemp((t) => Math.max(-20, t - 45));
          play("tap");
        }
      }
    },
    onTap: (item) => {
      if (item === "ice") {
        setHasIce(true);
        setTemp(-8);
      }
      if (item === "heater") setTemp((t) => Math.min(115, t + 45));
      if (item === "cooler") setTemp((t) => Math.max(-20, t - 45));
    },
  });

  const state =
    temp < 0
      ? { label: "حالة صلبة (ثلج)", desc: "الجزيئات متراصة وتهتز في مكانها فقط.", color: "#2457A7", spread: 0 }
      : temp < 100
        ? { label: "حالة سائلة (ماء)", desc: "انصهر الثلج! وتظهر قطرات تكثف على جدار الكوب البارد.", color: "#146B5E", spread: 8 }
        : { label: "حالة غازية (بخار)", desc: "غليان وتبخر سريع — تتباعد الجزيئات وتنطلق لأعلى!", color: "#C44A20", spread: 20 };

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
      <div className="flex flex-wrap gap-2">
        <LabShelfItem id="ice" label="مكعبات ثلج" icon="🧊" color="#2457A7" used={hasIce} onStartDrag={startDrag} />
        <LabShelfItem id="heater" label="تسخين (+45°C)" icon="🔆" color="#C44A20" onStartDrag={startDrag} />
        <LabShelfItem id="cooler" label="تبريد (-45°C)" icon="❄️" color="#2457A7" onStartDrag={startDrag} />
      </div>

      <LabDropZone
        zoneId="beaker"
        active={Boolean(drag)}
        isOver={drag?.overZoneId === "beaker"}
        registerZone={registerZone}
        label={`درجة الحرارة: ${temp}°C — ${state.label}`}
        hint="اسحب الثلج أو التسخين/التبريد هنا"
      >
        <svg viewBox="0 0 320 148" className="w-full h-40" aria-hidden="true">
          <rect x="105" y="38" width="110" height="96" rx="12" fill="#FFFDF9" stroke="#B5A996" strokeWidth="2.5" />
          {dots.map(([x, y], idx) => {
            const dx = ((idx % 3) - 1) * state.spread;
            const dy = temp >= 100 ? -(idx % 4) * 14 : (Math.floor(idx / 3) - 1) * (state.spread * 0.4);
            return <circle key={idx} cx={x + dx} cy={y + dy} r="6.5" fill={state.color} opacity="0.88" />;
          })}
        </svg>
      </LabDropZone>

      <input
        type="range"
        min={-20}
        max={120}
        value={temp}
        onChange={(e) => setTemp(Number(e.target.value))}
        className="w-full accent-[#2457A7] cursor-pointer"
      />

      <LabObservationBanner tone={temp >= 100 ? "warn" : "success"} text={`${state.label}: ${state.desc}`} />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 12. HeatTransferScene
export function HeatTransferScene() {
  const play = useLabSounds();
  const [tab, setTab] = useState<"conduction" | "convection">("conduction");
  const [hasMetal, setHasMetal] = useState(false);
  const [hasWood, setHasWood] = useState(false);
  const [convect, setConvect] = useState<"heater" | "freezer">("heater");

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "hot_cup") {
        if (item === "metal") setHasMetal(true);
        if (item === "wood") setHasWood(true);
      } else if (zone === "room_box") {
        if (item === "heater") setConvect("heater");
        if (item === "freezer") setConvect("freezer");
      }
      play("correct");
    },
    onTap: (item) => {
      if (item === "metal") setHasMetal(true);
      if (item === "wood") setHasWood(true);
      if (item === "heater") setConvect("heater");
      if (item === "freezer") setConvect("freezer");
    },
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab("conduction")}
          aria-pressed={tab === "conduction"}
          className={`px-3.5 py-2 min-h-[40px] rounded-xl border text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5 ${
            tab === "conduction" ? "bg-[#C44A20] border-[#C44A20] text-[#FFFDF9]" : "bg-[#FFFDF9] border-[#E4D9C8]"
          }`}
        >
          <Thermometer className="w-4 h-4 shrink-0" aria-hidden="true" /> 1) التوصيل الحراري (ملاعق)
        </button>
        <button
          type="button"
          onClick={() => setTab("convection")}
          aria-pressed={tab === "convection"}
          className={`px-3.5 py-2 min-h-[40px] rounded-xl border text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5 ${
            tab === "convection" ? "bg-[#2457A7] border-[#2457A7] text-[#FFFDF9]" : "bg-[#FFFDF9] border-[#E4D9C8]"
          }`}
        >
          <Wind className="w-4 h-4 shrink-0" aria-hidden="true" /> 2) الحمل الحراري (مدفأة وفريزر)
        </button>
      </div>

      {tab === "conduction" ? (
        <>
          <div className="flex flex-wrap gap-2">
            <LabShelfItem id="metal" label="ملعقة معدنية" icon="🥄" color="#C44A20" used={hasMetal} onStartDrag={startDrag} />
            <LabShelfItem id="wood" label="ملعقة خشبية" icon="🪵" color="#9A6B16" used={hasWood} onStartDrag={startDrag} />
          </div>
          <LabDropZone
            zoneId="hot_cup"
            active={Boolean(drag)}
            isOver={drag?.overZoneId === "hot_cup"}
            registerZone={registerZone}
            label="كوب ماء دافئ"
            hint="اسحب الملعقتين داخل الكوب"
          >
            <svg viewBox="0 0 280 140" className="w-full h-36" aria-hidden="true">
              <rect x="80" y="65" width="120" height="65" rx="10" fill="#FED7AA" stroke="#C44A20" strokeWidth="2.5" />
              {hasMetal && (
                <line x1="115" y1="118" x2="100" y2="24" stroke="#EF4444" strokeWidth="7" strokeLinecap="round" />
              )}
              {hasWood && (
                <line x1="165" y1="118" x2="180" y2="24" stroke="#A16207" strokeWidth="7" strokeLinecap="round" />
              )}
            </svg>
          </LabDropZone>
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <LabShelfItem id="heater" label="مدفأة (أسفل الغرفة)" icon="🔥" color="#C44A20" used={convect === "heater"} onStartDrag={startDrag} />
            <LabShelfItem id="freezer" label="فريزر (أعلى الثلاجة)" icon="❄️" color="#2457A7" used={convect === "freezer"} onStartDrag={startDrag} />
          </div>
          <LabDropZone
            zoneId="room_box"
            active={Boolean(drag)}
            isOver={drag?.overZoneId === "room_box"}
            registerZone={registerZone}
            label="تيارات الحمل الحراري في الهواء"
          >
            <svg viewBox="0 0 320 135" className="w-full h-36" aria-hidden="true">
              <rect x="65" y="16" width="190" height="106" rx="12" fill="#FFFDF9" stroke="#B5A996" strokeWidth="2" />
              {convect === "heater" ? (
                <>
                  <rect x="120" y="102" width="80" height="14" rx="4" fill="#C44A20" />
                  <path d="M 160 94 L 160 32 M 152 40 L 160 32 L 168 40" fill="none" stroke="#C44A20" strokeWidth="3" />
                  <path d="M 95 36 L 95 94" stroke="#2457A7" strokeWidth="2.5" />
                  <path d="M 225 36 L 225 94" stroke="#2457A7" strokeWidth="2.5" />
                </>
              ) : (
                <>
                  <rect x="115" y="22" width="90" height="16" rx="4" fill="#2457A7" />
                  <path d="M 160 44 L 160 104 M 152 96 L 160 104 L 168 96" fill="none" stroke="#2457A7" strokeWidth="3" />
                  <path d="M 95 102 L 95 44" stroke="#C44A20" strokeWidth="2.5" />
                  <path d="M 225 102 L 225 44" stroke="#C44A20" strokeWidth="2.5" />
                </>
              )}
            </svg>
          </LabDropZone>
        </>
      )}

      <LabObservationBanner
        tone="success"
        text={
          tab === "conduction"
            ? hasMetal && hasWood
              ? "سخنت الملعقة المعدنية بسرعة لأن المعدن موصل جيد، وبقيت الملعقة الخشبية باردة لأنها عازلة!"
              : "اسحب الملعقة المعدنية والخشبية إلى الماء الدافئ للمقارنة."
            : convect === "heater"
              ? "الهواء الساخن أقل كثافة فيرتفع لأعلى، ويهبط الهواء البارد مكانه لتدفئة الغرفة."
              : "الهواء البارد أكبر كثافة فيهبط لأسفل، ويصعد الهواء الأدفأ لأعلى فتتوزع البرودة."
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 13. ThermalSystemsScene
export function ThermalSystemsScene() {
  const play = useLabSounds();
  const [hasLid, setHasLid] = useState(false);
  const [hasWrap, setHasWrap] = useState(false);
  const [doubled, setDoubled] = useState(false);

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "vessel") {
        if (item === "lid") setHasLid(true);
        if (item === "wrap") setHasWrap(true);
        if (item === "water") setDoubled((d) => !d);
        play("correct");
      }
    },
    onTap: (item) => {
      if (item === "lid") setHasLid(true);
      if (item === "wrap") setHasWrap(true);
      if (item === "water") setDoubled((d) => !d);
    },
  });

  const sysName = hasWrap ? "نظام معزول (ترمس)" : hasLid ? "نظام مغلق" : "نظام مفتوح";
  const deltaT = doubled ? 8 : 16;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <LabShelfItem id="lid" label="غطاء محكم" icon="🧢" color="#2457A7" used={hasLid} onStartDrag={startDrag} />
        <LabShelfItem id="wrap" label="غلاف عازل حراري" icon="🧥" color="#7A4FB5" used={hasWrap} onStartDrag={startDrag} />
        <LabShelfItem id="water" label={doubled ? "كتلة مضاعفة (200 جم)" : "مضاعفة كتلة الماء"} icon="💧" color="#146B5E" used={doubled} onStartDrag={startDrag} />
      </div>

      <LabDropZone
        zoneId="vessel"
        active={Boolean(drag)}
        isOver={drag?.overZoneId === "vessel"}
        registerZone={registerZone}
        label={`${sysName} — الارتفاع في الحرارة لنفس الطاقة: +${deltaT}°C`}
        hint="اسحب الغطاء أو العازل أو الماء الإضافي هنا"
      >
        <svg viewBox="0 0 260 135" className="w-full h-36" aria-hidden="true">
          <rect
            x="85"
            y="42"
            width="90"
            height="80"
            rx="12"
            fill={hasWrap ? "#EDE9FE" : "#FFFDF9"}
            stroke={hasWrap ? "#7A4FB5" : "#5C6370"}
            strokeWidth={hasWrap ? 6 : 2.5}
          />
          <rect
            x="90"
            y={doubled ? 58 : 84}
            width="80"
            height={doubled ? 58 : 32}
            rx="6"
            fill="#60A5FA"
            opacity="0.6"
          />
          {(hasLid || hasWrap) && <rect x="80" y="34" width="100" height="10" rx="5" fill="#2457A7" />}
          {!hasLid && !hasWrap && (
            <g stroke="#94A3B8" strokeWidth="2.5" fill="none">
              <path d="M 115 36 Q 110 20 118 12" />
              <path d="M 145 36 Q 150 20 142 12" />
            </g>
          )}
        </svg>
      </LabDropZone>

      <LabObservationBanner
        tone="success"
        text={`${sysName}: ${
          hasWrap
            ? "لا يسمح بتبادل المادة ولا الطاقة."
            : hasLid
              ? "يسمح بتبادل الطاقة فقط ولا تتبخر المادة للخارج."
              : "يسمح بتبادل المادة (البخار) والطاقة مع الوسط المحيط."
        } وعند مضاعفة الكتلة يقل الارتفاع في الحرارة للنصف (+${deltaT}°C).`}
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 14. SoilWaterScene
export function SoilWaterScene() {
  const play = useLabSounds();
  const [hasSand, setHasSand] = useState(false);
  const [hasClay, setHasClay] = useState(false);
  const [sandWater, setSandWater] = useState(false);
  const [clayWater, setClayWater] = useState(false);

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "left_funnel") {
        if (item === "sand") setHasSand(true);
        if (item === "water" && hasSand) {
          setSandWater(true);
          play("correct");
        }
      } else if (zone === "right_funnel") {
        if (item === "clay") setHasClay(true);
        if (item === "water" && hasClay) {
          setClayWater(true);
          play("complete");
        }
      }
    },
    onTap: (item) => {
      if (item === "sand") setHasSand(true);
      if (item === "clay") setHasClay(true);
      if (item === "water") {
        if (hasSand) setSandWater(true);
        if (hasClay) setClayWater(true);
      }
    },
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <LabShelfItem id="sand" label="تربة رملية" icon="🏖️" color="#9A6B16" used={hasSand} onStartDrag={startDrag} />
        <LabShelfItem id="clay" label="تربة طينية" icon="🪴" color="#146B5E" used={hasClay} onStartDrag={startDrag} />
        <LabShelfItem id="water" label="إبريق ماء" icon="💧" color="#2457A7" used={sandWater && clayWater} onStartDrag={startDrag} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <LabDropZone
          zoneId="left_funnel"
          active={Boolean(drag && (drag.id === "sand" || drag.id === "water"))}
          isOver={drag?.overZoneId === "left_funnel"}
          registerZone={registerZone}
          label="قمع التربة الرملية"
          hint="اسحب الرمل ثم الماء"
        >
          <svg viewBox="0 0 140 135" className="w-full h-32" aria-hidden="true">
            <rect x="30" y="12" width="80" height="44" rx="8" fill={hasSand ? "#E9D8A6" : "#FFFDF9"} stroke="#B5A996" strokeWidth="2" />
            <rect x="38" y="74" width="64" height="50" rx="8" fill="#FFFDF9" stroke="#B5A996" strokeWidth="2" />
            {sandWater && <rect x="40" y="84" width="60" height="38" rx="4" fill="#2457A7" opacity="0.65" />}
          </svg>
        </LabDropZone>

        <LabDropZone
          zoneId="right_funnel"
          active={Boolean(drag && (drag.id === "clay" || drag.id === "water"))}
          isOver={drag?.overZoneId === "right_funnel"}
          registerZone={registerZone}
          label="قمع التربة الطينية"
          hint="اسحب الطين ثم الماء"
        >
          <svg viewBox="0 0 140 135" className="w-full h-32" aria-hidden="true">
            <rect x="30" y="12" width="80" height="44" rx="8" fill={hasClay ? "#8B6F4E" : "#FFFDF9"} stroke="#5C4932" strokeWidth="2" />
            {clayWater && <rect x="32" y="14" width="76" height="16" rx="4" fill="#2457A7" opacity="0.55" />}
            <rect x="38" y="74" width="64" height="50" rx="8" fill="#FFFDF9" stroke="#B5A996" strokeWidth="2" />
            {clayWater && <rect x="40" y="112" width="60" height="10" rx="4" fill="#2457A7" opacity="0.65" />}
          </svg>
        </LabDropZone>
      </div>

      <LabObservationBanner
        tone={sandWater && clayWater ? "success" : "info"}
        text={
          sandWater && clayWater
            ? "مرّ الماء بسرعة من التربة الرملية (فراغات واسعة)، بينما احتفظت التربة الطينية بمعظم الماء!"
            : "اسحب الرمل إلى القمع الأيمن والطين إلى الأيسر، ثم اسحب الماء فوقهما."
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 15. TectonicPlatesScene
export function TectonicPlatesScene() {
  const play = useLabSounds();
  const [mode, setMode] = useState<"divergent" | "convergent" | "transform">("divergent");
  const [step, setStep] = useState(50);
  const draggingPlates = useRef(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!draggingPlates.current || !svgRef.current) return;
      const rect = svgRef.current.getBoundingClientRect();
      const ratio = (e.clientX - rect.left) / Math.max(1, rect.width);
      setStep(Math.max(0, Math.min(100, Math.round(ratio * 100))));
    };
    const up = () => {
      draggingPlates.current = false;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

  const shift = Math.round((step / 100) * 34);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {([
          ["divergent", "تباعدية (البحر الأحمر)"],
          ["convergent", "تقاربية (جبال الهيمالايا)"],
          ["transform", "تطاحنية (صدع انزلاقي)"],
        ] as const).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => {
              play("tap");
              setMode(val);
            }}
            className={`px-3 py-1.5 rounded-xl border text-xs font-extrabold cursor-pointer ${
              mode === val ? "bg-[#2457A7] border-[#2457A7] text-[#FFFDF9]" : "bg-[#FFFDF9] border-[#E4D9C8]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <svg
        ref={svgRef}
        viewBox="0 0 320 155"
        className="w-full h-44 rounded-2xl bg-[#FFFDF9] border border-[#E4D9C8] touch-none select-none cursor-ew-resize"
        onPointerDown={() => {
          draggingPlates.current = true;
          play("tap");
        }}
      >
        <rect x="15" y="102" width="290" height="40" rx="8" fill="#C44A20" opacity="0.22" />
        <text x="160" y="128" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#C44A20">
          اسحب الصفائح بالماوس هنا — طبقة الأسينوسفير
        </text>
        {mode === "divergent" && (
          <>
            <rect x={160 - shift - 95} y="62" width="95" height="38" rx="6" fill="#9A6B16" opacity="0.85" />
            <rect x={160 + shift} y="62" width="95" height="38" rx="6" fill="#9A6B16" opacity="0.85" />
            {shift > 4 && <rect x={160 - shift} y="76" width={shift * 2} height="24" rx="4" fill="#2457A7" opacity="0.65" />}
          </>
        )}
        {mode === "convergent" && (
          <>
            <rect x={25 + shift * 0.8} y="62" width="110" height="38" rx="6" fill="#9A6B16" opacity="0.85" />
            <rect x={185 - shift * 0.8} y="62" width="110" height="38" rx="6" fill="#9A6B16" opacity="0.85" />
            <polygon points={`135,62 160,${62 - shift * 0.85} 185,62`} fill="#5C6370" />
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

      <LabObservationBanner
        tone="success"
        text={
          mode === "divergent"
            ? "الحركة التباعدية تكوّن قشرة محيطية جديدة مثل نشأة البحر الأحمر."
            : mode === "convergent"
              ? "تقارب الصفيحتين يدفع القشرة لأعلى لتكوين سلاسل جبال مثل الهيمالايا!"
              : "الحركة التطاحنية الانزلاقية تكوّن صدوعاً زلزالية طويلة."
        }
      />
    </div>
  );
}
