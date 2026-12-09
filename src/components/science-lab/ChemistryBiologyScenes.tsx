"use client";
import { FlaskConical, Gem } from "lucide-react";

import React, { useEffect, useState } from "react";
import {
  computeBalloonInflation,
  computeEquationBalance,
} from "@/lib/science-lab-workbench";
import {
  LabDragGhost,
  LabDropZone,
  LabObservationBanner,
  LabShelfItem,
  useLabDrag,
  useLabSounds,
} from "./LabDragKit";

// ------------------------------------------------------------------ 1. ChemReactionScene
export function ChemReactionScene() {
  const play = useLabSounds();
  const [hasVinegar, setHasVinegar] = useState(false);
  const [hasSoda, setHasSoda] = useState(false);
  const [hasLemon, setHasLemon] = useState(false);
  const [aged, setAged] = useState(false);

  const fizzing = hasVinegar && hasSoda;

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "beaker") {
        if (item === "vinegar") setHasVinegar(true);
        if (item === "soda") setHasSoda(true);
      } else if (zone === "apple" && item === "lemon") {
        setHasLemon(true);
      }
    },
    onTap: (item) => {
      if (item === "vinegar") setHasVinegar(true);
      if (item === "soda") setHasSoda(true);
      if (item === "lemon") setHasLemon(true);
    },
  });

  useEffect(() => {
    if (fizzing) play("complete");
  }, [fizzing, play]);

  const obs = fizzing && aged
    ? "شواهد التفاعل الكيميائي: تصاعد غاز CO₂ وفوران في الكأس، وتغيّر لون التفاحة غير المحمية بينما حماها حمض الليمون!"
    : fizzing
      ? "تفاعل كيميائي فوري! تصاعدت فقاعات غاز ثاني أكسيد الكربون عند خلط البيكربونات مع الخل. الآن اسحب الليمون على شريحة التفاح!"
      : aged && !hasLemon
        ? "تأكسدت شريحتا التفاح وتحولتا للون البني لأن تفاعلهما مع أكسجين الهواء تغيّر كيميائي."
        : "اسحب الخل وبيكربونات الصوديوم داخل الكأس، واسحب نصف الليمونة فوق شريحة التفاح الأولى.";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <LabShelfItem id="vinegar" label="خل طعام" icon="🍾" color="#9A6B16" used={hasVinegar} onStartDrag={startDrag} />
        <LabShelfItem id="soda" label="بيكربونات الصوديوم" icon="🥄" color="#2457A7" used={hasSoda} onStartDrag={startDrag} />
        <LabShelfItem id="lemon" label="عصير ليمون" icon="🍋" color="#146B5E" used={hasLemon} onStartDrag={startDrag} />
        <button
          type="button"
          onClick={() => {
            play("tap");
            setAged((a) => !a);
          }}
          className={`min-h-[48px] px-3.5 py-2 rounded-2xl border-2 text-xs sm:text-sm font-extrabold cursor-pointer transition-colors ${
            aged
              ? "bg-[#9A6B16] border-[#9A6B16] text-[#FFFDF9]"
              : "bg-[#FFFDF9] border-[#E4D9C8] text-[#1F242B] hover:border-[#9A6B16]"
          }`}
        >
          ⏱️ {aged ? "بعد 15 دقيقة في الهواء ✓" : "سرّع الوقت (15 دقيقة)"}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <LabDropZone
          zoneId="beaker"
          active={Boolean(drag && (drag.id === "vinegar" || drag.id === "soda"))}
          isOver={drag?.overZoneId === "beaker"}
          registerZone={registerZone}
          label="كأس التفاعل (خل + بيكربونات)"
          hint="اسحب الخل والبيكربونات هنا"
        >
          <svg viewBox="0 0 200 140" className="w-full h-36" aria-hidden="true">
            <path d="M55 25 L55 118 Q55 126 65 126 L135 126 Q145 126 145 118 L145 25" fill="#FFFDF9" stroke="#5C6370" strokeWidth="3" />
            {hasVinegar && (
              <rect x="58" y="72" width="84" height="51" rx="6" fill="#FDE68A" opacity="0.75" />
            )}
            {hasSoda && (
              <ellipse cx="100" cy="118" rx="28" ry="6" fill="#E2E8F0" />
            )}
            {fizzing && (
              <g>
                <ellipse cx="100" cy="68" rx="41" ry="12" fill="#FFFDF9" stroke="#93C5FD" strokeWidth="2" />
                {[72, 86, 100, 114, 126].map((cx, i) => (
                  <circle key={cx} cx={cx} cy={55} r={4 + (i % 2)} fill="#93C5FD" opacity="0.85">
                    <animate attributeName="cy" values="105;24;105" dur={`${1.1 + i * 0.22}s`} repeatCount="indefinite" />
                    <animate attributeName="opacity" values="0.9;0.15;0.9" dur={`${1.1 + i * 0.22}s`} repeatCount="indefinite" />
                  </circle>
                ))}
              </g>
            )}
          </svg>
        </LabDropZone>

        <LabDropZone
          zoneId="apple"
          active={Boolean(drag && drag.id === "lemon")}
          isOver={drag?.overZoneId === "apple"}
          registerZone={registerZone}
          label="شريحتا تفاح في الهواء"
          hint="اسحب الليمون لحماية شريحة 1"
        >
          <svg viewBox="0 0 200 140" className="w-full h-36" aria-hidden="true">
            <ellipse cx="100" cy="112" rx="76" ry="14" fill="#F2EADB" stroke="#B5A996" strokeWidth="2" />
            {/* Slice 1 */}
            <path d="M52 96 Q55 58 88 58 Q92 96 52 96 Z" fill={hasLemon ? "#FEF9C3" : aged ? "#A16207" : "#FEF3C7"} stroke="#B45309" strokeWidth="2.5" />
            <text x="72" y="108" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#1F242B">
              {hasLemon ? "بالليمون" : "شريحة 1"}
            </text>
            {/* Slice 2 */}
            <path d="M148 96 Q145 58 112 58 Q108 96 148 96 Z" fill={aged ? "#92400E" : "#FEF3C7"} stroke="#B45309" strokeWidth="2.5" />
            <text x="128" y="108" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#1F242B">بدون ليمون</text>
          </svg>
        </LabDropZone>
      </div>

      <LabObservationBanner tone={fizzing ? "success" : "info"} text={obs} />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 2. YeastBalloonScene
export function YeastBalloonScene() {
  const play = useLabSounds();
  const [hasWarmWater, setHasWarmWater] = useState(false);
  const [hasSugar, setHasSugar] = useState(false);
  const [hasYeast, setHasYeast] = useState(false);
  const [hasBalloon, setHasBalloon] = useState(false);

  const inflation = computeBalloonInflation({ hasWarmWater, hasSugar, hasYeast, hasBalloon });

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "bottle") {
        if (item === "water") setHasWarmWater(true);
        if (item === "sugar") setHasSugar(true);
        if (item === "yeast") setHasYeast(true);
        if (item === "balloon") setHasBalloon(true);
      }
    },
    onTap: (item) => {
      if (item === "water") setHasWarmWater(true);
      if (item === "sugar") setHasSugar(true);
      if (item === "yeast") setHasYeast(true);
      if (item === "balloon") setHasBalloon(true);
    },
  });

  useEffect(() => {
    if (inflation === 100) play("complete");
  }, [inflation, play]);

  const bRx = hasBalloon ? 14 + (inflation / 100) * 32 : 0;
  const bRy = hasBalloon ? 16 + (inflation / 100) * 36 : 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <LabShelfItem id="water" label="ماء دافئ" icon="💧" color="#2457A7" used={hasWarmWater} onStartDrag={startDrag} />
        <LabShelfItem id="sugar" label="ملعقة سكر" icon="🍬" color="#9A6B16" used={hasSugar} onStartDrag={startDrag} />
        <LabShelfItem id="yeast" label="خميرة فورية" icon="🥣" color="#C44A20" used={hasYeast} onStartDrag={startDrag} />
        <LabShelfItem id="balloon" label="بالون" icon="🎈" color="#7A4FB5" used={hasBalloon} onStartDrag={startDrag} />
      </div>

      <LabDropZone
        zoneId="bottle"
        active={Boolean(drag)}
        isOver={drag?.overZoneId === "bottle"}
        registerZone={registerZone}
        label={`نسبة انتفاخ البالون: ${inflation}٪`}
        hint="اسحب المكونات والبالون على الزجاجة"
      >
        <svg viewBox="0 0 300 175" className="w-full h-44" aria-hidden="true">
          {/* Balloon on top of neck */}
          {hasBalloon && (
            <g>
              <ellipse
                cx="150"
                cy={76 - bRy * 0.85}
                rx={bRx}
                ry={bRy}
                fill="#7A4FB5"
                opacity="0.85"
                stroke="#5B21B6"
                strokeWidth="2.5"
              />
              {inflation >= 35 && (
                <text x="150" y={80 - bRy * 0.85} textAnchor="middle" fontSize="11" fontWeight="bold" fill="#FFFDF9">
                  CO₂
                </text>
              )}
            </g>
          )}
          {/* Bottle */}
          <path
            d="M138 78 L138 96 L114 114 L114 162 Q114 168 122 168 L178 168 Q186 168 186 162 L186 114 L162 96 L162 78 Z"
            fill="#FFFDF9"
            stroke="#5C6370"
            strokeWidth="2.5"
          />
          {hasWarmWater && (
            <rect x="117" y="128" width="66" height="37" rx="5" fill={hasYeast ? "#D97706" : "#93C5FD"} opacity="0.55" />
          )}
          {hasSugar && (
            <circle cx="144" cy="158" r="3" fill="#FFFDF9" />
          )}
          {hasYeast && hasWarmWater && hasSugar && (
            <g>
              {[130, 145, 160, 170].map((cx, i) => (
                <circle key={cx} cx={cx} cy="140" r="3.5" fill="#FFFDF9">
                  <animate attributeName="cy" values="158;90;158" dur={`${1.1 + i * 0.25}s`} repeatCount="indefinite" />
                </circle>
              ))}
            </g>
          )}
        </svg>
      </LabDropZone>

      <LabObservationBanner
        tone={inflation === 100 ? "success" : "info"}
        text={
          inflation === 100
            ? "رائع! تغذت الخميرة على السكر في الماء الدافئ وأنتجت غاز ثاني أكسيد الكربون فانتفخ البالون!"
            : inflation > 10
              ? "بدأت الخميرة بالنشاط! أضف السكر والماء الدافئ ليزيد التنفس الخلوي وينتفخ البالون بالكامل."
              : "اسحب الماء الدافئ والسكر والخميرة داخل الزجاجة، ثم ثبّت البالون فوق الفوهة."
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 3. DiffusionCompressScene
export function DiffusionCompressScene() {
  const play = useLabSounds();
  const [coldDye, setColdDye] = useState(false);
  const [warmDye, setWarmDye] = useState(false);
  const [syringeMode, setSyringeMode] = useState<"air" | "water">("air");
  const [plunger, setPlunger] = useState(20); // 20 = pulled back, 75 = pushed in
  const draggingPlungerRef = React.useRef(false);
  const syringeSvgRef = React.useRef<SVGSVGElement | null>(null);

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (item === "dropper") {
        if (zone === "cold") setColdDye(true);
        if (zone === "warm") setWarmDye(true);
      }
    },
    onTap: (item) => {
      if (item === "dropper") {
        if (!coldDye) setColdDye(true);
        setWarmDye(true);
      }
    },
  });

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingPlungerRef.current || !syringeSvgRef.current) return;
      const rect = syringeSvgRef.current.getBoundingClientRect();
      const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 220;
      const maxPush = syringeMode === "air" ? 78 : 26;
      const clamped = Math.max(15, Math.min(maxPush, Math.round(relX - 20)));
      setPlunger(clamped);
    };
    const onUp = () => {
      draggingPlungerRef.current = false;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [syringeMode]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <LabShelfItem id="dropper" label="قطارة ملون طعام" icon="🧪" color="#7A4FB5" used={coldDye && warmDye} onStartDrag={startDrag} />
        <button
          type="button"
          onClick={() => {
            play("tap");
            setSyringeMode("air");
            setPlunger(20);
          }}
          className={`px-3 py-2 rounded-xl border text-xs font-extrabold cursor-pointer ${
            syringeMode === "air" ? "bg-[#2457A7] border-[#2457A7] text-[#FFFDF9]" : "bg-[#FFFDF9] border-[#E4D9C8]"
          }`}
        >
          💨 حقنة مملوءة بالهواء (غاز)
        </button>
        <button
          type="button"
          onClick={() => {
            play("tap");
            setSyringeMode("water");
            setPlunger(20);
          }}
          className={`px-3 py-2 rounded-xl border text-xs font-extrabold cursor-pointer ${
            syringeMode === "water" ? "bg-[#146B5E] border-[#146B5E] text-[#FFFDF9]" : "bg-[#FFFDF9] border-[#E4D9C8]"
          }`}
        >
          💧 حقنة مملوءة بالماء (سائل)
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <LabDropZone
          zoneId="cold"
          active={Boolean(drag && drag.id === "dropper")}
          isOver={drag?.overZoneId === "cold"}
          registerZone={registerZone}
          label="ماء بارد (انتشار بطيء)"
          hint="اسحب القطارة هنا"
        >
          <svg viewBox="0 0 180 120" className="w-full h-28" aria-hidden="true">
            <rect x="45" y="20" width="90" height="86" rx="10" fill="#EFF6FF" stroke="#2457A7" strokeWidth="2.5" />
            {coldDye && (
              <ellipse cx="90" cy="64" rx="18" ry="14" fill="#7A4FB5" opacity="0.55">
                <animate attributeName="rx" values="10;22;22" dur="2.5s" fill="freeze" />
              </ellipse>
            )}
          </svg>
        </LabDropZone>

        <LabDropZone
          zoneId="warm"
          active={Boolean(drag && drag.id === "dropper")}
          isOver={drag?.overZoneId === "warm"}
          registerZone={registerZone}
          label="ماء دافئ (انتشار سريع جداً)"
          hint="اسحب القطارة هنا"
        >
          <svg viewBox="0 0 180 120" className="w-full h-28" aria-hidden="true">
            <rect x="45" y="20" width="90" height="86" rx="10" fill={warmDye ? "#A855F7" : "#FEF2F2"} opacity={warmDye ? 0.65 : 1} stroke="#C44A20" strokeWidth="2.5" />
            {warmDye && (
              <circle cx="90" cy="64" r="32" fill="#7E22CE" opacity="0.45">
                <animate attributeName="r" values="8;38" dur="0.9s" fill="freeze" />
              </circle>
            )}
          </svg>
        </LabDropZone>
      </div>

      {/* Syringe interactive drag */}
      <div className="rounded-2xl bg-[#FFFDF9] border border-[#E4D9C8] p-3 space-y-2">
        <div className="text-xs font-extrabold text-[#1F242B]">
          اسحب مقبض المكبس لليمين واليسار بالماوس لاختبار الانضغاط ({syringeMode === "air" ? "هواء" : "ماء"}):
        </div>
        <svg
          ref={syringeSvgRef}
          viewBox="0 0 220 68"
          className="w-full h-20 touch-none select-none cursor-ew-resize"
          onPointerDown={() => {
            draggingPlungerRef.current = true;
            play("tap");
          }}
        >
          <rect x="75" y="18" width="110" height="32" rx="6" fill={syringeMode === "water" ? "#BFDBFE" : "#F8FAFC"} stroke="#5C6370" strokeWidth="2.5" />
          <rect x="185" y="29" width="22" height="10" rx="3" fill="#5C6370" />
          <line x1={plunger} y1="34" x2={plunger + 60} y2="34" stroke="#1F242B" strokeWidth="5" />
          <rect x={plunger - 6} y="16" width="10" height="36" rx="4" fill="#C44A20" />
          <rect x={plunger + 58} y="20" width="10" height="28" rx="3" fill="#1F242B" />
        </svg>
      </div>

      <LabObservationBanner
        tone={plunger > 45 || (coldDye && warmDye) ? "success" : "info"}
        text={
          syringeMode === "air" && plunger > 45
            ? "انضغط الهواء بسهولة لأن المسافات البينية بين جزيئات الغاز كبيرة جداً!"
            : syringeMode === "water" && plunger >= 24
              ? "لم ينضغط الماء تقريباً لأن جزيئات السائل متقاربة والمسافات بينها صغيرة."
              : "اسحب القطارة فوق الكأسين الدافئ والبارد، واسحب مكبس الحقنة لاختبار الانضغاط."
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 4. FoodTestScene
export function FoodTestScene() {
  const play = useLabSounds();
  const [placed, setPlaced] = useState<{ water: boolean; oil: boolean; potato: boolean }>({
    water: false,
    oil: false,
    potato: false,
  });
  const [dried, setDried] = useState(false);
  const [magnified, setMagnified] = useState(false);

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (item === "water" && zone === "water_z") setPlaced((p) => ({ ...p, water: true }));
      if (item === "oil" && zone === "oil_z") setPlaced((p) => ({ ...p, oil: true }));
      if (item === "potato" && zone === "potato_z") setPlaced((p) => ({ ...p, potato: true }));
      if (item === "lens") setMagnified(true);
    },
    onTap: (item) => {
      if (item === "water") setPlaced((p) => ({ ...p, water: true }));
      if (item === "oil") setPlaced((p) => ({ ...p, oil: true }));
      if (item === "potato") setPlaced((p) => ({ ...p, potato: true }));
      if (item === "lens") setMagnified(true);
    },
  });

  const allPlaced = placed.water && placed.oil && placed.potato;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <LabShelfItem id="water" label="قطرة ماء" icon="💧" color="#2457A7" used={placed.water} onStartDrag={startDrag} />
        <LabShelfItem id="oil" label="قطرة زيت" icon="🫒" color="#9A6B16" used={placed.oil} onStartDrag={startDrag} />
        <LabShelfItem id="potato" label="شريحة بطاطس" icon="🥔" color="#C44A20" used={placed.potato} onStartDrag={startDrag} />
        <LabShelfItem id="lens" label="عدسة مكبرة" icon="🔍" color="#146B5E" used={magnified} onStartDrag={startDrag} />
        <button
          type="button"
          disabled={!allPlaced}
          onClick={() => {
            play("complete");
            setDried(true);
          }}
          className="min-h-[48px] px-4 py-2 rounded-2xl border-2 border-[#9A6B16] bg-[#9A6B16] text-[#FFFDF9] text-xs font-extrabold cursor-pointer disabled:opacity-45"
        >
          ⏱️ {dried ? "جفّت الورقة ✓" : "انتظر حتى تجف الورقة"}
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2.5 p-3 rounded-2xl bg-[#E7D7BE] border-2 border-[#B5A996]">
        <LabDropZone
          zoneId="water_z"
          active={Boolean(drag && drag.id === "water")}
          isOver={drag?.overZoneId === "water_z"}
          registerZone={registerZone}
          label="خانة الماء"
        >
          <div className="h-20 flex flex-col items-center justify-center">
            {placed.water && (
              <div
                className={`w-10 h-10 rounded-full transition-all duration-500 ${
                  dried ? "border border-dashed border-[#94A3B8] opacity-35" : "bg-[#60A5FA]/65"
                }`}
              />
            )}
            <span className="text-[11px] font-bold text-[#5C6370] mt-1">
              {dried && placed.water ? "اختفت (تبخرت)" : placed.water ? "مبللة" : "اسحب الماء"}
            </span>
          </div>
        </LabDropZone>

        <LabDropZone
          zoneId="oil_z"
          active={Boolean(drag && drag.id === "oil")}
          isOver={drag?.overZoneId === "oil_z"}
          registerZone={registerZone}
          label="خانة الزيت"
        >
          <div className="h-20 flex flex-col items-center justify-center">
            {placed.oil && (
              <div
                className={`w-12 h-12 rounded-full border-2 border-[#CA8A04] transition-all ${
                  dried ? "bg-[#FEF08A]/85 shadow-inner" : "bg-[#FACC15]/75"
                } ${magnified ? "scale-110 ring-2 ring-[#146B5E]" : ""}`}
              />
            )}
            <span className="text-[11px] font-bold text-[#9A6B16] mt-1">
              {dried && placed.oil ? "بقعة شفافة باقية (دهون!)" : placed.oil ? "قطرة زيت" : "اسحب الزيت"}
            </span>
          </div>
        </LabDropZone>

        <LabDropZone
          zoneId="potato_z"
          active={Boolean(drag && drag.id === "potato")}
          isOver={drag?.overZoneId === "potato_z"}
          registerZone={registerZone}
          label="خانة البطاطس"
        >
          <div className="h-20 flex flex-col items-center justify-center">
            {placed.potato && (
              <div
                className={`w-11 h-9 rounded-xl bg-[#FEF3C7] border-2 border-[#B45309] flex items-center justify-center text-xs ${
                  magnified ? "scale-110 ring-2 ring-[#146B5E]" : ""
                }`}
              >
                {dried ? "أثر نشا" : "🥔"}
              </div>
            )}
            <span className="text-[11px] font-bold text-[#5C6370] mt-1">
              {dried && placed.potato ? "كربوهيدرات (لا شفافية)" : placed.potato ? "بطاطس" : "اسحب البطاطس"}
            </span>
          </div>
        </LabDropZone>
      </div>

      <LabObservationBanner
        tone={dried && allPlaced ? "success" : "info"}
        text={
          dried && allPlaced
            ? "النتيجة: يتبخر الماء، وتترك الدهون (الزيت) بقعة شفافة دائمة لا تزول بالجفاف، بينما تحتوي البطاطس على كربوهيدرات."
            : "اسحب العينات الثلاث إلى خاناتها على الورقة البنية، ثم اضغط «انتظر حتى تجف الورقة»."
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 5. CrystalSoilScene
export function CrystalSoilScene() {
  const play = useLabSounds();
  const [tab, setTab] = useState<"soil" | "crystal">("soil");
  const [hasSoil, setHasSoil] = useState(false);
  const [hasJarWater, setHasJarWater] = useState(false);
  const [settled, setSettled] = useState(false);

  const [hasWarm, setHasWarm] = useState(false);
  const [hasSalt, setHasSalt] = useState(false);
  const [hasString, setHasString] = useState(false);
  const [crystallized, setCrystallized] = useState(false);

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "jar") {
        if (item === "soil") setHasSoil(true);
        if (item === "jwater") setHasJarWater(true);
      } else if (zone === "crystal_cup") {
        if (item === "cwater") setHasWarm(true);
        if (item === "salt") setHasSalt(true);
        if (item === "string") setHasString(true);
      }
    },
    onTap: (item) => {
      if (item === "soil") setHasSoil(true);
      if (item === "jwater") setHasJarWater(true);
      if (item === "cwater") setHasWarm(true);
      if (item === "salt") setHasSalt(true);
      if (item === "string") setHasString(true);
    },
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab("soil")}
          aria-pressed={tab === "soil"}
          className={`px-3.5 py-2 min-h-[40px] rounded-xl border text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5 ${
            tab === "soil" ? "bg-[#2457A7] border-[#2457A7] text-[#FFFDF9]" : "bg-[#FFFDF9] border-[#E4D9C8]"
          }`}
        >
          <FlaskConical className="w-4 h-4 shrink-0" aria-hidden="true" /> 1) فصل مكونات التربة
        </button>
        <button
          type="button"
          onClick={() => setTab("crystal")}
          aria-pressed={tab === "crystal"}
          className={`px-3.5 py-2 min-h-[40px] rounded-xl border text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5 ${
            tab === "crystal" ? "bg-[#146B5E] border-[#146B5E] text-[#FFFDF9]" : "bg-[#FFFDF9] border-[#E4D9C8]"
          }`}
        >
          <Gem className="w-4 h-4 shrink-0" aria-hidden="true" /> 2) تبلر الأملاح على الخيط
        </button>
      </div>

      {tab === "soil" ? (
        <>
          <div className="flex flex-wrap gap-2">
            <LabShelfItem id="soil" label="تربة حديقة" icon="🪴" color="#9A6B16" used={hasSoil} onStartDrag={startDrag} />
            <LabShelfItem id="jwater" label="ماء" icon="💧" color="#2457A7" used={hasJarWater} onStartDrag={startDrag} />
            <button
              type="button"
              disabled={!hasSoil || !hasJarWater}
              onClick={() => {
                play("complete");
                setSettled(true);
              }}
              className="min-h-[48px] px-4 py-2 rounded-2xl bg-[#9A6B16] text-[#FFFDF9] text-xs font-extrabold cursor-pointer disabled:opacity-45"
            >
              🫨 {settled ? "ترسّبت الطبقات ✓" : "رُجّ البرطمان واتركه يستقر"}
            </button>
          </div>
          <LabDropZone
            zoneId="jar"
            active={Boolean(drag && (drag.id === "soil" || drag.id === "jwater"))}
            isOver={drag?.overZoneId === "jar"}
            registerZone={registerZone}
            label="برطمان فصل التربة"
          >
            <svg viewBox="0 0 280 150" className="w-full h-40" aria-hidden="true">
              <rect x="95" y="18" width="90" height="118" rx="10" fill="#FFFDF9" stroke="#5C6370" strokeWidth="2.5" />
              {settled ? (
                <>
                  <rect x="98" y="34" width="84" height="22" fill="#BFDBFE" opacity="0.6" />
                  <ellipse cx="140" cy="36" rx="34" ry="4" fill="#3F2E18" />
                  <text x="200" y="38" fontSize="10" fontWeight="bold" fill="#146B5E">دبال عائم</text>
                  <rect x="98" y="56" width="84" height="24" fill="#A8A29E" opacity="0.65" />
                  <text x="200" y="72" fontSize="10" fontWeight="bold" fill="#5C6370">طمي وطين</text>
                  <rect x="98" y="80" width="84" height="26" fill="#E9D8A6" />
                  <text x="200" y="96" fontSize="10" fontWeight="bold" fill="#9A6B16">رمل</text>
                  <rect x="98" y="106" width="84" height="26" fill="#78716C" />
                  <text x="200" y="122" fontSize="10" fontWeight="bold" fill="#1F242B">حصى ثقيل</text>
                </>
              ) : (
                <>
                  {hasJarWater && <rect x="98" y="45" width="84" height="87" fill="#93C5FD" opacity="0.55" />}
                  {hasSoil && <rect x="98" y="102" width="84" height="30" fill="#8B6F4E" opacity="0.85" />}
                </>
              )}
            </svg>
          </LabDropZone>
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <LabShelfItem id="cwater" label="ماء دافئ" icon="💧" color="#2457A7" used={hasWarm} onStartDrag={startDrag} />
            <LabShelfItem id="salt" label="3 ملاعق ملح" icon="🧂" color="#9A6B16" used={hasSalt} onStartDrag={startDrag} />
            <LabShelfItem id="string" label="خيط قطني + قلم" icon="🧵" color="#146B5E" used={hasString} onStartDrag={startDrag} />
            <button
              type="button"
              disabled={!hasWarm || !hasSalt || !hasString}
              onClick={() => {
                play("complete");
                setCrystallized(true);
              }}
              className="min-h-[48px] px-4 py-2 rounded-2xl bg-[#146B5E] text-[#FFFDF9] text-xs font-extrabold cursor-pointer disabled:opacity-45"
            >
              ✨ {crystallized ? "نمت البلورات ✓" : "تبخير الماء وتكوين البلورات"}
            </button>
          </div>
          <LabDropZone
            zoneId="crystal_cup"
            active={Boolean(drag)}
            isOver={drag?.overZoneId === "crystal_cup"}
            registerZone={registerZone}
            label="كوب التبلر"
          >
            <svg viewBox="0 0 280 145" className="w-full h-36" aria-hidden="true">
              <rect x="95" y="34" width="90" height="98" rx="10" fill="#FFFDF9" stroke="#5C6370" strokeWidth="2.5" />
              {hasWarm && (
                <rect x="98" y={crystallized ? 82 : 52} width="84" height={crystallized ? 46 : 76} rx="6" fill="#BFDBFE" opacity="0.55" />
              )}
              {hasString && (
                <>
                  <line x1="78" y1="30" x2="202" y2="30" stroke="#F59E0B" strokeWidth="6" strokeLinecap="round" />
                  <line x1="140" y1="30" x2="140" y2="112" stroke="#1F242B" strokeWidth="2.5" />
                </>
              )}
              {crystallized && (
                <g fill="#FFFDF9" stroke="#2457A7" strokeWidth="1.5">
                  <polygon points="132,74 140,66 148,74 140,82" />
                  <polygon points="130,90 140,80 150,90 140,100" />
                  <polygon points="133,104 140,97 147,104 140,111" />
                </g>
              )}
            </svg>
          </LabDropZone>
        </>
      )}

      <LabObservationBanner
        tone={settled || crystallized ? "success" : "info"}
        text={
          tab === "soil"
            ? settled
              ? "استقر الحصى الأثقل في القاع، ثم الرمل، ثم الطمي والطين، وطفا الدبال العضوي الخفيف على السطح!"
              : "اسحب التربة والماء داخل البرطمان ثم اضغط رُجّ البرطمان."
            : crystallized
              ? "بتبخر الماء تركّز المحلول وتجمّعت بلورات الملح الهندسية المتلألئة على الخيط!"
              : "اسحب الماء الدافئ والملح والخيط داخل الكوب ثم اضغط تبخير الماء."
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 6. CeleryWaterScene
export function CeleryWaterScene() {
  const play = useLabSounds();
  const [hasWater, setHasWater] = useState(false);
  const [hasDye, setHasDye] = useState(false);
  const [hasCelery, setHasCelery] = useState(false);
  const [rise, setRise] = useState(0);

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "beaker") {
        if (item === "water") setHasWater(true);
        if (item === "dye") setHasDye(true);
        if (item === "celery") setHasCelery(true);
      }
    },
    onTap: (item) => {
      if (item === "water") setHasWater(true);
      if (item === "dye") setHasDye(true);
      if (item === "celery") setHasCelery(true);
    },
  });

  useEffect(() => {
    if (!hasWater || !hasDye || !hasCelery) return;
    if (rise >= 100) {
      play("complete");
      return;
    }
    const t = setTimeout(() => setRise((r) => Math.min(100, r + 15)), 450);
    return () => clearTimeout(t);
  }, [hasWater, hasDye, hasCelery, rise, play]);

  const stemFill = hasWater && hasDye ? (rise / 100) * 62 : 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <LabShelfItem id="water" label="ماء" icon="💧" color="#2457A7" used={hasWater} onStartDrag={startDrag} />
        <LabShelfItem id="dye" label="ملون طعام أحمر" icon="🧪" color="#C93B3B" used={hasDye} onStartDrag={startDrag} />
        <LabShelfItem id="celery" label="عود كرفس بأوراقه" icon="🥬" color="#146B5E" used={hasCelery} onStartDrag={startDrag} />
      </div>

      <LabDropZone
        zoneId="beaker"
        active={Boolean(drag)}
        isOver={drag?.overZoneId === "beaker"}
        registerZone={registerZone}
        label="صعود الماء عبر أوعية الخشب"
        hint="اسحب الماء والملون والكرفس هنا"
      >
        <svg viewBox="0 0 280 165" className="w-full h-44" aria-hidden="true">
          <rect x="98" y="80" width="84" height="72" rx="10" fill="#FFFDF9" stroke="#5C6370" strokeWidth="2.5" />
          {hasWater && (
            <rect
              x="101"
              y="102"
              width="78"
              height="47"
              rx="6"
              fill={hasDye ? "#EF4444" : "#93C5FD"}
              opacity="0.65"
            />
          )}
          {hasCelery && (
            <g>
              <rect x="134" y="42" width="12" height="100" rx="5" fill="#86EFAC" stroke="#15803D" strokeWidth="2" />
              {stemFill > 0 && (
                <>
                  <line x1="138" y1="138" x2="138" y2={138 - stemFill} stroke="#DC2626" strokeWidth="2.5" />
                  <line x1="142" y1="138" x2="142" y2={138 - stemFill} stroke="#DC2626" strokeWidth="2.5" />
                </>
              )}
              <ellipse cx="126" cy="40" rx="16" ry="11" fill={rise >= 80 ? "#FCA5A5" : "#4ADE80"} stroke="#15803D" strokeWidth="2" />
              <ellipse cx="154" cy="40" rx="16" ry="11" fill={rise >= 80 ? "#FCA5A5" : "#4ADE80"} stroke="#15803D" strokeWidth="2" />
            </g>
          )}
        </svg>
      </LabDropZone>

      <LabObservationBanner
        tone={rise >= 80 ? "success" : "info"}
        text={
          rise >= 80
            ? "واضح جداً! ارتفع الماء الملون بالأحمر داخل أنابيب الخشب في الساق حتى لوّن الأوراق في الأعلى!"
            : "اسحب الماء ثم الملون الأحمر ثم عود الكرفس إلى الكأس لتتبع رحلة الماء."
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 7. DesertLeafScene
export function DesertLeafScene() {
  const play = useLabSounds();
  const [wetFlat, setWetFlat] = useState(false);
  const [wetRolled, setWetRolled] = useState(false);
  const [hasSun, setHasSun] = useState(false);

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (item === "water") {
        if (zone === "flat") setWetFlat(true);
        if (zone === "rolled") setWetRolled(true);
      } else if (item === "sun" && zone === "sun_slot") {
        setHasSun(true);
        play("complete");
      }
    },
    onTap: (item) => {
      if (item === "water") {
        setWetFlat(true);
        setWetRolled(true);
      }
      if (item === "sun") {
        setHasSun(true);
        play("complete");
      }
    },
  });

  const flatMoisture = !wetFlat ? 0 : hasSun ? 18 : 100;
  const rolledMoisture = !wetRolled ? 0 : hasSun ? 79 : 100;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <LabShelfItem id="water" label="كوب ماء" icon="💧" color="#2457A7" used={wetFlat && wetRolled} onStartDrag={startDrag} />
        <LabShelfItem id="sun" label="شمس الصحراء" icon="☀️" color="#C44A20" used={hasSun} onStartDrag={startDrag} />
      </div>

      <LabDropZone
        zoneId="sun_slot"
        active={Boolean(drag && drag.id === "sun")}
        isOver={drag?.overZoneId === "sun_slot"}
        registerZone={registerZone}
        label={hasSun ? "الشمس تسطع بحرارة الصحراء ☀️" : "موضع الشمس (اسحب الشمس هنا)"}
      >
        <div className="h-10 flex items-center justify-center text-2xl">
          {hasSun ? "☀️🔥☀️" : "☁️"}
        </div>
      </LabDropZone>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <LabDropZone
          zoneId="flat"
          active={Boolean(drag && drag.id === "water")}
          isOver={drag?.overZoneId === "flat"}
          registerZone={registerZone}
          label={`ورقة عريضة مفرودة — الرطوبة: ${flatMoisture}٪`}
          hint="اسحب الماء هنا"
        >
          <div className="h-20 flex flex-col items-center justify-center">
            <div className={`w-32 h-10 rounded-lg border-2 ${wetFlat ? (hasSun ? "bg-[#FEF3C7] border-[#D97706]" : "bg-[#BFDBFE] border-[#2457A7]") : "bg-[#FFFDF9] border-[#B5A996]"} flex items-center justify-center text-xs font-bold`}>
              {hasSun && wetFlat ? "تبخّر سريع 💨💨💨" : "منديل مفرود واسع"}
            </div>
          </div>
        </LabDropZone>

        <LabDropZone
          zoneId="rolled"
          active={Boolean(drag && drag.id === "water")}
          isOver={drag?.overZoneId === "rolled"}
          registerZone={registerZone}
          label={`ورقة صحراوية ملفوفة — الرطوبة: ${rolledMoisture}٪`}
          hint="اسحب الماء هنا"
        >
          <div className="h-20 flex flex-col items-center justify-center">
            <div className={`w-16 h-10 rounded-full border-2 ${wetRolled ? "bg-[#93C5FD] border-[#146B5E]" : "bg-[#FFFDF9] border-[#B5A996]"} flex items-center justify-center text-xs font-bold`}>
              {hasSun && wetRolled ? "تبخّر قليل 💧" : "ملفوف"}
            </div>
          </div>
        </LabDropZone>
      </div>

      <LabObservationBanner
        tone={hasSun && wetFlat && wetRolled ? "success" : "info"}
        text={
          hasSun && wetFlat && wetRolled
            ? "احتفظ المنديل الملفوف بـ 79٪ من مائه بينما جفّ المفرود تقريباً! هكذا تحمي أوراق نباتات الصحراء الصغيرة والملفوفة الماء."
            : "اسحب الماء فوق المنديلين المفرود والملفوف، ثم اسحب شمس الصحراء لمراقبة فقدان الماء."
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 8. SeedGerminationScene
export function SeedGerminationScene() {
  const play = useLabSounds();
  const [hasBean, setHasBean] = useState(false);
  const [hasWater, setHasWater] = useState(false);
  const [hasSun, setHasSun] = useState(false);
  const [day, setDay] = useState(1);

  const canGrow = hasBean && hasWater;

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "cup") {
        if (item === "bean") setHasBean(true);
        if (item === "water") setHasWater(true);
        if (item === "sun") setHasSun(true);
      }
    },
    onTap: (item) => {
      if (item === "bean") setHasBean(true);
      if (item === "water") setHasWater(true);
      if (item === "sun") setHasSun(true);
    },
  });

  const stemH = canGrow ? Math.round((day - 1) * (hasSun ? 7 : 4.5)) : 0;
  const heightCm = (stemH * 0.14).toFixed(1);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <LabShelfItem id="bean" label="حبات فول" icon="🫘" color="#9A6B16" used={hasBean} onStartDrag={startDrag} />
        <LabShelfItem id="water" label="ماء لترطيب القطن" icon="💧" color="#2457A7" used={hasWater} onStartDrag={startDrag} />
        <LabShelfItem id="sun" label="ضوء الشمس" icon="☀️" color="#C44A20" used={hasSun} onStartDrag={startDrag} />
      </div>

      <LabDropZone
        zoneId="cup"
        active={Boolean(drag)}
        isOver={drag?.overZoneId === "cup"}
        registerZone={registerZone}
        label={`كوب الإنبات — الطول بالمسطرة: ${heightCm} سم`}
        hint="اسحب الفول والماء والضوء هنا"
      >
        <svg viewBox="0 0 280 155" className="w-full h-40" aria-hidden="true">
          {hasSun && <circle cx="42" cy="28" r="14" fill="#F59E0B" />}
          {/* Ruler */}
          <rect x="210" y="25" width="22" height="118" rx="3" fill="#FEF3C7" stroke="#9A6B16" strokeWidth="1.5" />
          {[40, 60, 80, 100, 120].map((y) => (
            <line key={y} x1="210" y1={y} x2="222" y2={y} stroke="#9A6B16" strokeWidth="1.5" />
          ))}
          {/* Cup & cotton */}
          <rect x="98" y="65" width="84" height="78" rx="10" fill="#FFFDF9" stroke="#5C6370" strokeWidth="2.5" />
          <rect x="102" y="112" width="76" height="26" rx="8" fill={hasWater ? "#DBEAFE" : "#F8FAFC"} />
          {hasBean && <ellipse cx="140" cy="116" rx="11" ry="7" fill="#A16207" />}
          {canGrow && day >= 2 && (
            <path d={`M140 120 Q135 ${124 + day} 142 ${126 + Math.min(14, day * 2)}`} fill="none" stroke="#D97706" strokeWidth="2.5" />
          )}
          {canGrow && stemH > 2 && (
            <g>
              <line x1="140" y1="112" x2="140" y2={112 - stemH} stroke="#16A34A" strokeWidth="4" strokeLinecap="round" />
              {/* Cotyledons (أوراق بذرية) */}
              {day >= 4 && (
                <>
                  <ellipse cx="129" cy={112 - stemH * 0.45} rx="9" ry="5" fill="#A3E635" stroke="#15803D" strokeWidth="1.5" />
                  <ellipse cx="151" cy={112 - stemH * 0.45} rx="9" ry="5" fill="#A3E635" stroke="#15803D" strokeWidth="1.5" />
                </>
              )}
              {/* True leaves (أوراق حقيقية) */}
              {day >= 7 && (
                <>
                  <polygon points={`140,${112 - stemH} 118,${104 - stemH} 128,${118 - stemH}`} fill="#15803D" />
                  <polygon points={`140,${112 - stemH} 162,${104 - stemH} 152,${118 - stemH}`} fill="#15803D" />
                </>
              )}
            </g>
          )}
        </svg>
      </LabDropZone>

      <label className="block space-y-1">
        <div className="flex justify-between text-xs font-extrabold text-[#1F242B]">
          <span>تقدّم الأيام بعد الزراعة</span>
          <span className="px-2 py-0.5 rounded-full bg-[#146B5E]/12 text-[#146B5E]">اليوم {day}</span>
        </div>
        <input
          type="range"
          min={1}
          max={10}
          disabled={!canGrow}
          value={day}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (next >= 8 && day < 8) play("complete");
            setDay(next);
          }}
          className="w-full accent-[#146B5E] cursor-pointer disabled:opacity-45"
        />
      </label>

      <LabObservationBanner
        tone={canGrow && day >= 7 ? "success" : "info"}
        text={
          !canGrow
            ? "اسحب حبات الفول والماء والضوء إلى الكوب لبدء الإنبات."
            : day >= 7
              ? "ظهرت الأوراق البذرية الملساء أولاً لتغذية النبتة، ثم نمت الأوراق الحقيقية الخضراء في القمة لصنع الغذاء!"
              : "حرّك شريط الأيام لملاحظة الجذور والأوراق البذرية ثم الأوراق الحقيقية."
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 9. FlowerFruitScene
export function FlowerFruitScene() {
  const play = useLabSounds();
  const [opened, setOpened] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "fruit") {
        if (item === "open") {
          setOpened(true);
          play("correct");
        }
        if (item === "lens" && opened) {
          setZoomed(true);
          play("complete");
        }
      }
    },
    onTap: (item) => {
      if (item === "open") setOpened(true);
      if (item === "lens" && opened) {
        setZoomed(true);
        play("complete");
      }
    },
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <LabShelfItem id="open" label="فتح الثمرة بأمان" icon="🔪" color="#C44A20" used={opened} onStartDrag={startDrag} />
        <LabShelfItem id="lens" label="عدسة مكبرة" icon="🔍" color="#2457A7" used={zoomed} disabled={!opened} onStartDrag={startDrag} />
      </div>

      <LabDropZone
        zoneId="fruit"
        active={Boolean(drag)}
        isOver={drag?.overZoneId === "fruit"}
        registerZone={registerZone}
        label={zoomed ? "تكبير البذور بالعدسة" : opened ? "الثمرة مفتوحة من الداخل" : "ثمرة فلفل كاملة"}
      >
        <svg viewBox="0 0 280 140" className="w-full h-36" aria-hidden="true">
          <ellipse cx="140" cy="116" rx="95" ry="14" fill="#F2EADB" stroke="#B5A996" strokeWidth="2" />
          {!opened ? (
            <g>
              <path d="M136 30 Q140 20 148 26" stroke="#15803D" strokeWidth="5" fill="none" strokeLinecap="round" />
              <rect x="108" y="34" width="64" height="72" rx="22" fill="#EF4444" stroke="#B91C1C" strokeWidth="2.5" />
            </g>
          ) : (
            <g>
              <path d="M84 42 Q76 104 114 104 L126 42 Z" fill="#FECACA" stroke="#DC2626" strokeWidth="4" />
              <path d="M196 42 Q204 104 166 104 L154 42 Z" fill="#FECACA" stroke="#DC2626" strokeWidth="4" />
              {[58, 70, 82, 92].map((y) => (
                <g key={y}>
                  <circle cx="110" cy={y} r="4" fill="#FDE047" stroke="#A16207" strokeWidth="1" />
                  <circle cx="170" cy={y} r="4" fill="#FDE047" stroke="#A16207" strokeWidth="1" />
                </g>
              ))}
              {zoomed && (
                <g>
                  <circle cx="222" cy="52" r="28" fill="#FFFDF9" stroke="#2457A7" strokeWidth="3" />
                  <circle cx="215" cy="46" r="6" fill="#FDE047" stroke="#A16207" strokeWidth="1.5" />
                  <circle cx="229" cy="58" r="6" fill="#FDE047" stroke="#A16207" strokeWidth="1.5" />
                </g>
              )}
            </g>
          )}
        </svg>
      </LabDropZone>

      <LabObservationBanner
        tone={zoomed ? "success" : "info"}
        text={
          zoomed
            ? "البذور داخل الثمرة كانت بويضات في الزهرة، وتحوّل مبيض الزهرة إلى هذه الثمرة لتحمي البذور!"
            : opened
              ? "ممتاز! ظهرت البذور المرتبة داخل الثمرة — الآن اسحب العدسة المكبرة لفحصها عن قرب."
              : "اسحب أداة الفتح فوق الثمرة لرؤية ما بداخلها."
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 10. InsectBuilderScene
export function InsectBuilderScene({ labTitle }: { labTitle: string }) {
  const play = useLabSounds();
  const isButterfly = /فراشة|شرنقة/.test(labTitle);
  const [parts, setParts] = useState<Record<string, boolean>>({
    head: false,
    thorax: false,
    abdomen: false,
    legs: false,
    wings: false,
  });

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (item === zone) {
        setParts((p) => ({ ...p, [item]: true }));
      }
    },
    onTap: (item) => {
      setParts((p) => ({ ...p, [item]: true }));
    },
  });

  const count = Object.values(parts).filter(Boolean).length;
  const complete = count === 5;

  useEffect(() => {
    if (complete) play("complete");
  }, [complete, play]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <LabShelfItem id="head" label="الرأس + قرنا الاستشعار" icon="🐜" color="#146B5E" used={parts.head} onStartDrag={startDrag} />
        <LabShelfItem id="thorax" label="الصدر" icon="🟤" color="#9A6B16" used={parts.thorax} onStartDrag={startDrag} />
        <LabShelfItem id="abdomen" label="البطن" icon="🟠" color="#C44A20" used={parts.abdomen} onStartDrag={startDrag} />
        <LabShelfItem id="legs" label="6 أرجل (3 أزواج)" icon="🦵" color="#2457A7" used={parts.legs} onStartDrag={startDrag} />
        <LabShelfItem id="wings" label={isButterfly ? "جناحا الفراشة" : "جناحان"} icon="🦋" color="#7A4FB5" used={parts.wings} onStartDrag={startDrag} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <LabDropZone zoneId="head" active={drag?.id === "head"} isOver={drag?.overZoneId === "head"} registerZone={registerZone} label="1. الرأس">
          <div className="h-14 flex items-center justify-center text-2xl">{parts.head ? "🐜✓" : "⭕ رأس"}</div>
        </LabDropZone>
        <LabDropZone zoneId="thorax" active={drag?.id === "thorax" || drag?.id === "legs" || drag?.id === "wings"} isOver={drag?.overZoneId === "thorax"} registerZone={registerZone} label="2. الصدر">
          <div className="h-14 flex items-center justify-center text-2xl">{parts.thorax ? "🟤✓" : "⭕ صدر"}</div>
        </LabDropZone>
        <LabDropZone zoneId="abdomen" active={drag?.id === "abdomen"} isOver={drag?.overZoneId === "abdomen"} registerZone={registerZone} label="3. البطن">
          <div className="h-14 flex items-center justify-center text-2xl">{parts.abdomen ? "🟠✓" : "⭕ بطن"}</div>
        </LabDropZone>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <LabDropZone zoneId="legs" active={drag?.id === "legs"} isOver={drag?.overZoneId === "legs"} registerZone={registerZone} label="الأرجل الستة (على الصدر)">
          <div className="h-12 flex items-center justify-center text-sm font-extrabold text-[#2457A7]">
            {parts.legs ? "3 أزواج أرجل متصلة بالصدر ✓" : "اسحب الـ 6 أرجل هنا"}
          </div>
        </LabDropZone>
        <LabDropZone zoneId="wings" active={drag?.id === "wings"} isOver={drag?.overZoneId === "wings"} registerZone={registerZone} label="الجناحان">
          <div className="h-12 flex items-center justify-center text-sm font-extrabold text-[#7A4FB5]">
            {parts.wings ? (isButterfly ? "تمدّد الجناحان وامتلآ بالسائل ✓" : "جناحان على الصدر ✓") : "اسحب الجناحين هنا"}
          </div>
        </LabDropZone>
      </div>

      {/* Live assembled SVG insect */}
      <svg viewBox="0 0 320 120" className="w-full h-32 rounded-2xl bg-[#FFFDF9] border border-[#E4D9C8]" aria-hidden="true">
        {parts.wings && (
          <g opacity="0.75">
            <ellipse cx="150" cy="36" rx="34" ry="18" fill={isButterfly ? "#C084FC" : "#93C5FD"} stroke="#5B21B6" strokeWidth="2">
              {complete && <animate attributeName="ry" values="18;12;18" dur="0.7s" repeatCount="indefinite" />}
            </ellipse>
            <ellipse cx="172" cy="84" rx="34" ry="18" fill={isButterfly ? "#C084FC" : "#93C5FD"} stroke="#5B21B6" strokeWidth="2">
              {complete && <animate attributeName="ry" values="18;12;18" dur="0.7s" repeatCount="indefinite" />}
            </ellipse>
          </g>
        )}
        {parts.legs && (
          <g stroke="#1F242B" strokeWidth="2.5">
            <line x1="145" y1="60" x2="128" y2="26" />
            <line x1="160" y1="60" x2="160" y2="22" />
            <line x1="175" y1="60" x2="192" y2="26" />
            <line x1="145" y1="60" x2="128" y2="94" />
            <line x1="160" y1="60" x2="160" y2="98" />
            <line x1="175" y1="60" x2="192" y2="94" />
          </g>
        )}
        {parts.abdomen && <ellipse cx="220" cy="60" rx="38" ry="20" fill="#EA580C" stroke="#9A3412" strokeWidth="2" />}
        {parts.thorax && <ellipse cx="160" cy="60" rx="26" ry="18" fill="#B45309" stroke="#78350F" strokeWidth="2" />}
        {parts.head && (
          <g>
            <circle cx="122" cy="60" r="15" fill="#146B5E" />
            <path d="M112 52 Q96 36 86 40" fill="none" stroke="#1F242B" strokeWidth="2" />
            <path d="M112 68 Q96 84 86 80" fill="none" stroke="#1F242B" strokeWidth="2" />
          </g>
        )}
      </svg>

      <LabObservationBanner
        tone={complete ? "success" : "info"}
        text={
          complete
            ? isButterfly
              ? "خرجت الفراشة المكتملة! جسم الحشرة البالغة يتكون من (رأس + صدر + بطن) و6 أرجل متصلة بالصدر."
              : "أحسنت! تتكون الحشرة البالغة دائماً من 3 أجزاء رئيسية: رأس وصدر وبطن، وتخرج الـ 6 أرجل من الصدر."
            : `تم تركيب ${count} من 5 أجزاء — اسحب باقي الأجزاء إلى خاناتها.`
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 11. PhotosynthesisScene
export function PhotosynthesisScene() {
  const play = useLabSounds();
  const [hasPlant, setHasPlant] = useState(false);
  const [lightMode, setLightMode] = useState<"none" | "sun" | "dark">("none");
  const [temp, setTemp] = useState(24);

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "beaker" && item === "plant") setHasPlant(true);
      if (zone === "lamp") {
        if (item === "sun") setLightMode("sun");
        if (item === "dark") setLightMode("dark");
        play("correct");
      }
    },
    onTap: (item) => {
      if (item === "plant") setHasPlant(true);
      if (item === "sun") setLightMode("sun");
      if (item === "dark") setLightMode("dark");
    },
  });

  const tempFactor = temp <= 22 ? Math.max(0.2, temp / 22) : Math.max(0.1, 1 - (temp - 22) / 26);
  const rate = !hasPlant || lightMode !== "sun" ? 0 : Math.round(tempFactor * 100);
  const bubbleCount = Math.round(rate / 15);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <LabShelfItem id="plant" label="نبات مائي (إيلوديا)" icon="🌿" color="#146B5E" used={hasPlant} onStartDrag={startDrag} />
        <LabShelfItem id="sun" label="مصباح الشمس" icon="☀️" color="#C44A20" used={lightMode === "sun"} onStartDrag={startDrag} />
        <LabShelfItem id="dark" label="غطاء معتم (ظلام)" icon="🌑" color="#1F242B" used={lightMode === "dark"} onStartDrag={startDrag} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <LabDropZone
          zoneId="lamp"
          active={Boolean(drag && (drag.id === "sun" || drag.id === "dark"))}
          isOver={drag?.overZoneId === "lamp"}
          registerZone={registerZone}
          label="مصدر الإضاءة"
          hint="اسحب الشمس أو الغطاء المعتم"
        >
          <div className="h-28 flex flex-col items-center justify-center text-3xl">
            {lightMode === "sun" ? "☀️💡" : lightMode === "dark" ? "🌑📦" : "⭕ ضع إضاءة"}
            <span className="text-xs font-extrabold mt-2 text-[#5C6370]">
              {lightMode === "sun" ? "ضوء قوي" : lightMode === "dark" ? "ظلام تام" : "لم يوضع بعد"}
            </span>
          </div>
        </LabDropZone>

        <LabDropZone
          zoneId="beaker"
          active={Boolean(drag && drag.id === "plant")}
          isOver={drag?.overZoneId === "beaker"}
          registerZone={registerZone}
          label={`انطلاق الأكسجين: ${rate}٪`}
          hint="اسحب النبات المائي هنا"
          className="sm:col-span-2"
        >
          <svg viewBox="0 0 260 130" className="w-full h-32" aria-hidden="true">
            <rect
              x="65"
              y="18"
              width="130"
              height="102"
              rx="12"
              fill={lightMode === "dark" ? "#334155" : "#DBEAFE"}
              opacity={lightMode === "dark" ? 0.78 : 0.45}
              stroke="#2457A7"
              strokeWidth="2.5"
            />
            {hasPlant && (
              <ellipse cx="130" cy="96" rx="34" ry="13" fill="#146B5E" />
            )}
            {Array.from({ length: bubbleCount }, (_, i) => (
              <circle key={i} cx={105 + i * 11} cy={70} r="3.5" fill="#FFFDF9" stroke="#146B5E" strokeWidth="1.5">
                <animate attributeName="cy" values="90;26;90" dur={`${0.9 + (i % 3) * 0.3}s`} repeatCount="indefinite" />
              </circle>
            ))}
          </svg>
        </LabDropZone>
      </div>

      <label className="block space-y-1">
        <div className="flex justify-between text-xs font-bold text-[#1F242B]">
          <span>درجة حرارة الماء</span>
          <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[#146B5E]" dir="ltr">{temp}°C</span>
        </div>
        <input type="range" min={5} max={45} value={temp} onChange={(e) => setTemp(Number(e.target.value))} className="w-full accent-[#146B5E] cursor-pointer" />
      </label>

      <LabObservationBanner
        tone={rate >= 70 ? "success" : "info"}
        text={
          lightMode === "dark"
            ? "في الظلام يتوقف البناء الضوئي ولا تنطلق فقاعات الأكسجين!"
            : rate >= 70
              ? "ممتاز! تتصاعد فقاعات غاز الأكسجين بكثافة في وجود الضوء والحرارة المعتدلة."
              : "اسحب النبات داخل الكأس ثم اسحب مصباح الشمس لبدء انطلاق الأكسجين."
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}

// ------------------------------------------------------------------ 12. EquationBalanceScene
export function EquationBalanceScene() {
  const play = useLabSounds();
  const [h2, setH2] = useState(1);
  const [o2, setO2] = useState(1);
  const [h2o, setH2o] = useState(1);

  const state = computeEquationBalance(h2, o2, h2o);

  const { drag, registerZone, startDrag } = useLabDrag({
    onDrop: (item, zone) => {
      if (zone === "left_pan") {
        if (item === "H2") setH2((v) => Math.min(4, v + 1));
        if (item === "O2") setO2((v) => Math.min(4, v + 1));
      } else if (zone === "right_pan" && item === "H2O") {
        setH2o((v) => Math.min(4, v + 1));
      }
    },
    onTap: (item) => {
      if (item === "H2") setH2((v) => Math.min(4, v + 1));
      if (item === "O2") setO2((v) => Math.min(4, v + 1));
      if (item === "H2O") setH2o((v) => Math.min(4, v + 1));
    },
  });

  useEffect(() => {
    if (state.balanced) play("complete");
  }, [state.balanced, play]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <LabShelfItem id="H2" label="أضف جزيء H₂" icon="⚪" color="#2457A7" onStartDrag={startDrag} />
        <LabShelfItem id="O2" label="أضف جزيء O₂" icon="🔵" color="#2457A7" onStartDrag={startDrag} />
        <LabShelfItem id="H2O" label="أضف جزيء H₂O" icon="💧" color="#146B5E" onStartDrag={startDrag} />
      </div>

      {/* Tilting balance visual */}
      <svg viewBox="0 0 320 110" className="w-full h-28 rounded-2xl bg-[#FFFDF9] border border-[#E4D9C8]" aria-hidden="true">
        <polygon points="150,104 160,82 170,104" fill="#5C6370" />
        <g style={{ transform: `rotate(${state.tiltDeg}deg)`, transformOrigin: "160px 82px", transition: "transform 350ms ease" }}>
          <line x1="55" y1="82" x2="265" y2="82" stroke={state.balanced ? "#146B5E" : "#1F242B"} strokeWidth="5" strokeLinecap="round" />
          <rect x="40" y="54" width="76" height="24" rx="8" fill="#EFF6FF" stroke="#2457A7" strokeWidth="2" />
          <text x="78" y="70" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#2457A7" direction="ltr">{h2}H₂ + {o2}O₂</text>
          <rect x="204" y="54" width="76" height="24" rx="8" fill="#ECFDF5" stroke="#146B5E" strokeWidth="2" />
          <text x="242" y="70" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#146B5E" direction="ltr">{h2o}H₂O</text>
        </g>
      </svg>

      <div className="grid grid-cols-2 gap-3">
        <LabDropZone
          zoneId="left_pan"
          active={Boolean(drag && (drag.id === "H2" || drag.id === "O2"))}
          isOver={drag?.overZoneId === "left_pan"}
          registerZone={registerZone}
          label={`كفة المتفاعلات: H=${state.leftH} | O=${state.leftO}`}
          hint="اسحب H₂ أو O₂ هنا"
        >
          <div className="flex flex-wrap gap-1.5 justify-center">
            <button type="button" onClick={() => setH2((v) => Math.max(1, v - 1))} className="px-2.5 py-1 rounded-xl bg-[#F2EADB] text-xs font-extrabold cursor-pointer">
              H₂: {h2} (-1)
            </button>
            <button type="button" onClick={() => setO2((v) => Math.max(1, v - 1))} className="px-2.5 py-1 rounded-xl bg-[#F2EADB] text-xs font-extrabold cursor-pointer">
              O₂: {o2} (-1)
            </button>
          </div>
        </LabDropZone>

        <LabDropZone
          zoneId="right_pan"
          active={Boolean(drag && drag.id === "H2O")}
          isOver={drag?.overZoneId === "right_pan"}
          registerZone={registerZone}
          label={`كفة النواتج: H=${state.rightH} | O=${state.rightO}`}
          hint="اسحب H₂O هنا"
        >
          <div className="flex flex-wrap gap-1.5 justify-center">
            <button type="button" onClick={() => setH2o((v) => Math.max(1, v - 1))} className="px-2.5 py-1 rounded-xl bg-[#F2EADB] text-xs font-extrabold cursor-pointer">
              H₂O: {h2o} (-1)
            </button>
          </div>
        </LabDropZone>
      </div>

      <LabObservationBanner
        tone={state.balanced ? "success" : "warn"}
        text={
          state.balanced
            ? `اتّزن الميزان! المعادلة (${h2} H₂ + ${o2} O₂ → ${h2o} H₂O) تحقق قانون بقاء الكتلة.`
            : "الكفتان غير متساويتين — اسحب الجزيئات إلى الكفتين (أو انقص منها) حتى تتساوى ذرات H و O."
        }
      />
      <LabDragGhost drag={drag} />
    </div>
  );
}
