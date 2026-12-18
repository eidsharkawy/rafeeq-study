"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Eraser, Eye, EyeOff, SkipForward, Undo2, Volume2 } from "lucide-react";
import { speakArabic, speakEnglishKg } from "@/lib/kg-audio";
import type { KgTraceRound } from "@/lib/kg-engine";
import { getStrokesForGlyph } from "@/lib/kg-strokes";
import { playFeedbackSound } from "@/lib/tts";
import { RafiqFace } from "../learn/RafiqFace";

const MASK_SIZE = 64;
const DILATE_RADIUS = 4; // ~6% of 64

type PenColor = "rainbow" | string;
const PEN_COLORS: Array<{ id: PenColor; label: string; bg: string }> = [
  { id: "rainbow", label: "قوس قزح", bg: "linear-gradient(135deg, #E53935, #FFD600, #2EAD4B, #1E88E5, #8E24AA)" },
  { id: "#E53935", label: "أحمر", bg: "#E53935" },
  { id: "#1E88E5", label: "أزرق", bg: "#1E88E5" },
  { id: "#2EAD4B", label: "أخضر", bg: "#2EAD4B" },
  { id: "#FF8A00", label: "برتقالي", bg: "#FF8A00" },
  { id: "#8E24AA", label: "بنفسجي", bg: "#8E24AA" },
  { id: "#1F242B", label: "أسود", bg: "#1F242B" },
];

interface InkPoint {
  x: number;
  y: number;
}
interface InkStroke {
  color: PenColor;
  width: number;
  points: InkPoint[];
}

function buildGlyphMask(glyph: string, lang: "ar" | "en"): Uint8Array {
  const off = document.createElement("canvas");
  off.width = MASK_SIZE;
  off.height = MASK_SIZE;
  const ctx = off.getContext("2d");
  const mask = new Uint8Array(MASK_SIZE * MASK_SIZE);
  if (!ctx) return mask;

  ctx.clearRect(0, 0, MASK_SIZE, MASK_SIZE);
  ctx.fillStyle = "#000000";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const fontFamily =
    lang === "en"
      ? 'var(--font-jakarta), "Plus Jakarta Sans", Arial, sans-serif'
      : 'var(--font-cairo), Cairo, Arial, sans-serif';
  ctx.font = `700 ${Math.round(MASK_SIZE * 0.72)}px ${fontFamily}`;
  ctx.fillText(glyph, MASK_SIZE / 2, MASK_SIZE / 2 + (lang === "ar" ? 2 : 0));

  const img = ctx.getImageData(0, 0, MASK_SIZE, MASK_SIZE).data;
  for (let i = 0; i < MASK_SIZE * MASK_SIZE; i++) {
    if (img[i * 4 + 3] > 32) mask[i] = 1;
  }
  return mask;
}

function dilateMask(src: Uint8Array, radius: number): Uint8Array {
  const dst = new Uint8Array(MASK_SIZE * MASK_SIZE);
  const r2 = radius * radius;
  for (let y = 0; y < MASK_SIZE; y++) {
    for (let x = 0; x < MASK_SIZE; x++) {
      if (!src[y * MASK_SIZE + x]) continue;
      for (let dy = -radius; dy <= radius; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= MASK_SIZE) continue;
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > r2) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= MASK_SIZE) continue;
          dst[ny * MASK_SIZE + nx] = 1;
        }
      }
    }
  }
  return dst;
}

function countOnes(arr: Uint8Array): number {
  let c = 0;
  for (let i = 0; i < arr.length; i++) c += arr[i];
  return c;
}

function renderAllStrokes(
  canvas: HTMLCanvasElement,
  size: number,
  strokes: InkStroke[],
  active: InkStroke | null
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
    canvas.width = size * dpr;
    canvas.height = size * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);

  const list = active ? [...strokes, active] : strokes;
  let totalDist = 0;

  for (const s of list) {
    const pts = s.points;
    if (pts.length === 0) continue;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = s.width;

    if (pts.length === 1) {
      ctx.fillStyle = s.color === "rainbow" ? `hsl(${Math.round((totalDist * 0.7) % 360)}, 82%, 48%)` : s.color;
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, s.width / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      continue;
    }

    if (s.color === "rainbow") {
      let prevMid = pts[0];
      for (let i = 1; i < pts.length; i++) {
        const p0 = pts[i - 1];
        const p1 = pts[i];
        const mid = i === pts.length - 1 ? p1 : { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
        totalDist += Math.hypot(p1.x - p0.x, p1.y - p0.y);
        ctx.strokeStyle = `hsl(${Math.round((totalDist * 0.7) % 360)}, 82%, 48%)`;
        ctx.beginPath();
        ctx.moveTo(prevMid.x, prevMid.y);
        ctx.quadraticCurveTo(p0.x, p0.y, mid.x, mid.y);
        ctx.stroke();
        prevMid = mid;
      }
    } else {
      ctx.strokeStyle = s.color;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const midX = (pts[i].x + pts[i + 1].x) / 2;
        const midY = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
      }
      ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function KgTraceActivity({
  rounds,
  soundMuted,
  ttsAccent,
  onNoArabicVoice,
  onComplete,
}: {
  rounds: KgTraceRound[];
  soundMuted: boolean;
  ttsAccent: "en-US" | "en-GB";
  onNoArabicVoice: () => void;
  onComplete: (mistakes: number) => void;
}) {
  const [index, setIndex] = useState(0);
  const [canvasSize, setCanvasSize] = useState(320);
  const [statusMsg, setStatusMsg] = useState("اتّبع النقط واكتب بإصبعك أو الماوس");
  const [failedTries, setFailedTries] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);
  const [roundDone, setRoundDone] = useState(false);
  const [animatingStroke, setAnimatingStroke] = useState(false);
  const [penColor, setPenColor] = useState<PenColor>("rainbow");
  const [wideBrush, setWideBrush] = useState(false);
  const [showGuide, setShowGuide] = useState(true);
  const [strokeCount, setStrokeCount] = useState(0);

  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const demoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const strokesRef = useRef<InkStroke[]>([]);
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const evalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);
  const effectiveGlyphRef = useRef<string>("");
  const glyphMaskRef = useRef<Uint8Array | null>(null);
  const dilatedGlyphRef = useRef<Uint8Array | null>(null);
  const showGuideRef = useRef(showGuide);
  useEffect(() => {
    showGuideRef.current = showGuide;
  }, [showGuide]);

  const current = rounds[index];

  const resolvedStrokes = useMemo(() => {
    if (!current) return undefined;
    if (current.strokes && current.strokes.length > 0) return current.strokes;
    return getStrokesForGlyph(current.glyph);
  }, [current]);

  useEffect(() => {
    const updateSize = () => {
      // على الجوال والتابلت الكانفس على قد ارتفاع الشاشة كمان،
      // عشان أزرار التتبع تفضل باينة من غير سكرول صفحة.
      const byHeight = window.innerWidth < 1024 ? Math.floor(window.innerHeight * 0.42) : 420;
      const s = Math.min(Math.floor(window.innerWidth * 0.92), 420, byHeight);
      setCanvasSize(Math.max(220, s));
    };
    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, []);

  const speakCurrent = useCallback(() => {
    if (!current || soundMuted) return;
    if (current.lang === "en") {
      speakEnglishKg(current.speakText, { accent: ttsAccent, slow: true, enabled: !soundMuted });
    } else {
      void speakArabic(current.speakText, { enabled: !soundMuted }).then((res) => {
        if (res.noArabicVoice) onNoArabicVoice();
      });
    }
  }, [current, soundMuted, ttsAccent, onNoArabicVoice]);

  const drawGuide = useCallback(
    (glyph: string, lang: "ar" | "en", filled = false, visible = true) => {
      const demo = demoCanvasRef.current;
      if (!demo) return;
      const ctx = demo.getContext("2d");
      if (!ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      demo.width = canvasSize * dpr;
      demo.height = canvasSize * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, canvasSize, canvasSize);

      // Subtle notebook baselines
      ctx.save();
      ctx.strokeStyle = "#E4D9C8";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(20, canvasSize * 0.5);
      ctx.lineTo(canvasSize - 20, canvasSize * 0.5);
      ctx.stroke();
      ctx.restore();

      if (!visible && !filled) return;

      const fontFamily =
        lang === "en"
          ? 'var(--font-jakarta), "Plus Jakarta Sans", Arial, sans-serif'
          : 'var(--font-cairo), Cairo, Arial, sans-serif';
      ctx.save();
      ctx.font = `800 ${Math.round(canvasSize * 0.62)}px ${fontFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const cx = canvasSize / 2;
      const cy = canvasSize / 2 + (lang === "ar" ? 6 : 0);

      if (filled) {
        ctx.fillStyle = "rgba(20, 107, 94, 0.28)";
        ctx.fillText(glyph, cx, cy);
        ctx.strokeStyle = "#146B5E";
        ctx.lineWidth = 4;
        ctx.strokeText(glyph, cx, cy);
      } else {
        ctx.fillStyle = "rgba(31, 36, 43, 0.06)";
        ctx.fillText(glyph, cx, cy);
        ctx.strokeStyle = "rgba(36, 87, 167, 0.45)";
        ctx.lineWidth = 2.5;
        ctx.setLineDash([7, 7]);
        ctx.strokeText(glyph, cx, cy);
      }
      ctx.restore();
    },
    [canvasSize]
  );

  const clearInk = useCallback(() => {
    if (evalTimerRef.current) {
      clearTimeout(evalTimerRef.current);
      evalTimerRef.current = null;
    }
    strokesRef.current = [];
    activeStrokeRef.current = null;
    setStrokeCount(0);
    const ink = inkCanvasRef.current;
    if (ink) renderAllStrokes(ink, canvasSize, [], null);
  }, [canvasSize]);

  const advanceRound = useCallback(
    (extraSkipPenalty = 0) => {
      const nextSkipped = skippedCount + extraSkipPenalty;
      if (index + 1 >= rounds.length) {
        onComplete(nextSkipped);
      } else {
        setSkippedCount(nextSkipped);
        setIndex((i) => i + 1);
      }
    },
    [index, rounds.length, skippedCount, onComplete]
  );

  const [prevCurrent, setPrevCurrent] = useState(current);
  if (prevCurrent !== current) {
    setPrevCurrent(current);
    setRoundDone(false);
    setFailedTries(0);
    setStatusMsg("اتّبع النقط واكتب بإصبعك أو الماوس");
    setAnimatingStroke(false);
    setStrokeCount(0);
  }

  useEffect(() => {
    if (!current) return;
    let alive = true;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (evalTimerRef.current) {
      clearTimeout(evalTimerRef.current);
      evalTimerRef.current = null;
    }
    strokesRef.current = [];
    activeStrokeRef.current = null;
    const ink = inkCanvasRef.current;
    if (ink) renderAllStrokes(ink, canvasSize, [], null);

    void (async () => {
      try {
        if (typeof document !== "undefined" && document.fonts) {
          await document.fonts.ready;
        }
      } catch {
        // ignore font API issues
      }
      if (!alive) return;

      let glyph = current.glyph;
      let mask = buildGlyphMask(glyph, current.lang);
      let count = countOnes(mask);

      if (count < MASK_SIZE * MASK_SIZE * 0.01 && glyph.includes("\u200D")) {
        const stripped = glyph.replace(/\u200D/g, "");
        const fallbackMask = buildGlyphMask(stripped, current.lang);
        const fallbackCount = countOnes(fallbackMask);
        if (fallbackCount >= count) {
          glyph = stripped;
          mask = fallbackMask;
          count = fallbackCount;
        }
      }

      if (count < MASK_SIZE * MASK_SIZE * 0.01) {
        advanceRound(0);
        return;
      }

      effectiveGlyphRef.current = glyph;
      glyphMaskRef.current = mask;
      dilatedGlyphRef.current = dilateMask(mask, DILATE_RADIUS);
      drawGuide(glyph, current.lang, false, showGuideRef.current);
      speakCurrent();
    })();

    return () => {
      alive = false;
      if (evalTimerRef.current) clearTimeout(evalTimerRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [current, canvasSize, drawGuide, speakCurrent, advanceRound]);

  const evaluateDrawing = useCallback(() => {
    if (!current || roundDone || strokesRef.current.length === 0) return;
    const ink = inkCanvasRef.current;
    const glyphMask = glyphMaskRef.current;
    const dilatedGlyph = dilatedGlyphRef.current;
    if (!ink || !glyphMask || !dilatedGlyph) return;

    const small = document.createElement("canvas");
    small.width = MASK_SIZE;
    small.height = MASK_SIZE;
    const sctx = small.getContext("2d");
    if (!sctx) return;
    sctx.drawImage(ink, 0, 0, MASK_SIZE, MASK_SIZE);
    const data = sctx.getImageData(0, 0, MASK_SIZE, MASK_SIZE).data;

    const inkMask = new Uint8Array(MASK_SIZE * MASK_SIZE);
    let inkTotal = 0;
    for (let i = 0; i < MASK_SIZE * MASK_SIZE; i++) {
      if (data[i * 4 + 3] > 28) {
        inkMask[i] = 1;
        inkTotal += 1;
      }
    }
    if (inkTotal < 8) return;

    const dilatedInk = dilateMask(inkMask, DILATE_RADIUS);
    let glyphTotal = 0;
    let glyphCovered = 0;
    for (let i = 0; i < MASK_SIZE * MASK_SIZE; i++) {
      if (glyphMask[i]) {
        glyphTotal += 1;
        if (dilatedInk[i]) glyphCovered += 1;
      }
    }

    let inkStray = 0;
    for (let i = 0; i < MASK_SIZE * MASK_SIZE; i++) {
      if (inkMask[i] && !dilatedGlyph[i]) inkStray += 1;
    }

    const coverage = glyphTotal > 0 ? glyphCovered / glyphTotal : 0;
    const stray = inkTotal > 0 ? inkStray / inkTotal : 1;

    if (coverage >= current.minCoverage && stray <= current.maxStray) {
      setRoundDone(true);
      setStatusMsg("برافو! خطك جميل ✨");
      drawGuide(effectiveGlyphRef.current || current.glyph, current.lang, true, true);
      playFeedbackSound("correct", !soundMuted);
      speakCurrent();
      setTimeout(() => {
        advanceRound(0);
      }, 950);
    } else {
      setFailedTries((n) => n + 1);
      setStatusMsg("كمّل 👆");
    }
  }, [current, roundDone, drawGuide, soundMuted, speakCurrent, advanceRound]);

  const getLocalCoords = (e: React.PointerEvent<HTMLCanvasElement>): InkPoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvasSize,
      y: ((e.clientY - rect.top) / rect.height) * canvasSize,
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (roundDone || activePointerId.current !== null) return;
    e.preventDefault();
    if (evalTimerRef.current) {
      clearTimeout(evalTimerRef.current);
      evalTimerRef.current = null;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }
    activePointerId.current = e.pointerId;
    const pt = getLocalCoords(e);
    const width = Math.max(12, Math.round(canvasSize * (wideBrush ? 0.11 : 0.08)));
    activeStrokeRef.current = { color: penColor, width, points: [pt] };
    if (inkCanvasRef.current) {
      renderAllStrokes(inkCanvasRef.current, canvasSize, strokesRef.current, activeStrokeRef.current);
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (roundDone || activePointerId.current !== e.pointerId || !activeStrokeRef.current) return;
    e.preventDefault();
    const pt = getLocalCoords(e);
    activeStrokeRef.current.points.push(pt);
    if (inkCanvasRef.current) {
      renderAllStrokes(inkCanvasRef.current, canvasSize, strokesRef.current, activeStrokeRef.current);
    }
  };

  const onPointerUpOrCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    activePointerId.current = null;
    if (activeStrokeRef.current) {
      strokesRef.current = [...strokesRef.current, activeStrokeRef.current];
      activeStrokeRef.current = null;
      setStrokeCount(strokesRef.current.length);
      if (inkCanvasRef.current) {
        renderAllStrokes(inkCanvasRef.current, canvasSize, strokesRef.current, null);
      }
    }
    if (evalTimerRef.current) clearTimeout(evalTimerRef.current);
    evalTimerRef.current = setTimeout(() => {
      evaluateDrawing();
    }, 500);
  };

  const undoLastStroke = () => {
    if (roundDone || strokesRef.current.length === 0) return;
    if (evalTimerRef.current) {
      clearTimeout(evalTimerRef.current);
      evalTimerRef.current = null;
    }
    strokesRef.current = strokesRef.current.slice(0, -1);
    setStrokeCount(strokesRef.current.length);
    if (inkCanvasRef.current) {
      renderAllStrokes(inkCanvasRef.current, canvasSize, strokesRef.current, null);
    }
  };

  const playStrokeDemo = () => {
    if (!resolvedStrokes || resolvedStrokes.length === 0 || animatingStroke || !current) return;
    const demo = demoCanvasRef.current;
    if (!demo) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const strokes = resolvedStrokes;
    const scale = (v: number) => (v / 100) * (canvasSize * 0.68) + canvasSize * 0.16;

    const drawNumberedStarts = (ctx: CanvasRenderingContext2D) => {
      strokes.forEach((line, sIdx) => {
        const [sx, sy] = line[0];
        const x = scale(sx);
        const y = scale(sy);
        ctx.save();
        ctx.fillStyle = "#C44A20";
        ctx.beginPath();
        ctx.arc(x, y, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#FFFDF9";
        ctx.font = "bold 12px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(sIdx + 1), x, y + 0.5);
        ctx.restore();
      });
    };

    if (reducedMotion) {
      drawGuide(effectiveGlyphRef.current || current.glyph, current.lang, false, showGuide);
      const ctx = demo.getContext("2d");
      if (ctx) drawNumberedStarts(ctx);
      return;
    }

    setAnimatingStroke(true);
    let sIdx = 0;
    const perStrokeMs = 1400;
    let strokeStart = performance.now();

    const step = (now: number) => {
      const ctx = demo.getContext("2d");
      if (!ctx || sIdx >= strokes.length) {
        drawGuide(effectiveGlyphRef.current || current.glyph, current.lang, false, showGuide);
        setAnimatingStroke(false);
        return;
      }

      drawGuide(effectiveGlyphRef.current || current.glyph, current.lang, false, showGuide);
      drawNumberedStarts(ctx);

      const t = Math.min(1, (now - strokeStart) / perStrokeMs);
      const line = strokes[sIdx];
      const segs = Math.max(1, line.length - 1);
      const f = t * segs;
      const segIdx = Math.min(segs - 1, Math.floor(f));
      const localT = f - segIdx;
      const [x1, y1] = line[segIdx];
      const [x2, y2] = line[Math.min(line.length - 1, segIdx + 1)];
      const px = scale(x1 + (x2 - x1) * localT);
      const py = scale(y1 + (y2 - y1) * localT);
      const angle = Math.atan2(scale(y2) - scale(y1), scale(x2) - scale(x1));

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);
      ctx.fillStyle = "#2457A7";
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#FFFDF9";
      ctx.beginPath();
      ctx.moveTo(7, 0);
      ctx.lineTo(-4, -5);
      ctx.lineTo(-4, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      if (t >= 1) {
        sIdx += 1;
        strokeStart = now;
      }
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  };

  if (!current) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <RafiqFace mood="thinking" feedback={false} className="rafiq-kg-face w-14 shrink-0 sm:w-16" />
          {current.hintEmoji && <span className="text-3xl leading-none">{current.hintEmoji}</span>}
          <div>
            <div className="text-base sm:text-lg font-extrabold text-[#1F242B]">
              {current.displayLabel}
            </div>
            {current.hintWord && (
              <div
                className="text-xs font-bold text-[#5C6370]"
                dir={current.lang === "en" ? "ltr" : "rtl"}
                lang={current.lang}
              >
                {current.hintWord}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-full bg-[#F2EADB] text-xs font-extrabold text-[#5C6370]">
            {index + 1} / {rounds.length}
          </span>
          <button
            type="button"
            onClick={speakCurrent}
            aria-label="نطق الحرف"
            className="tactile-btn tactile-btn-soft min-h-[48px] min-w-[48px] px-3 rounded-2xl inline-flex items-center justify-center text-[#2457A7] cursor-pointer"
          >
            <Volume2 className="w-5 h-5" />
          </button>
        </div>
      </div>

      <p className="text-center text-sm sm:text-base font-extrabold text-[#146B5E]">{statusMsg}</p>

      {/* Pen color & size bar */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {PEN_COLORS.map((c) => {
          const active = penColor === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setPenColor(c.id)}
              aria-label={c.label}
              title={c.label}
              className={`w-11 h-11 rounded-full border-[3px] cursor-pointer transition-transform ${
                active ? "border-[#1F242B] scale-110 shadow" : "border-[#E4D9C8]"
              }`}
              style={{ background: c.bg }}
            />
          );
        })}
        <button
          type="button"
          onClick={() => setWideBrush((w) => !w)}
          className="tactile-btn tactile-btn-soft min-h-[44px] px-3.5 rounded-2xl text-xs font-extrabold cursor-pointer"
        >
          {wideBrush ? "قلم: عريض 🖌️" : "قلم: عادي ✏️"}
        </button>
      </div>

      <div className="flex justify-center">
        <div
          className="relative rounded-3xl bg-[#FFFDF9] border-2 border-[#E4D9C8] shadow-inner overflow-hidden select-none touch-none"
          style={{ width: canvasSize, height: canvasSize, touchAction: "none" }}
        >
          <canvas
            ref={demoCanvasRef}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />
          <canvas
            ref={inkCanvasRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUpOrCancel}
            onPointerCancel={onPointerUpOrCancel}
            style={{ touchAction: "none" }}
            className="absolute inset-0 w-full h-full cursor-crosshair touch-none"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={undoLastStroke}
          disabled={strokeCount === 0 || roundDone}
          className="tactile-btn tactile-btn-soft min-h-[52px] px-4 py-2.5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
        >
          <Undo2 className="w-4 h-4 text-[#2457A7]" />
          <span>تراجع ↩</span>
        </button>

        <button
          type="button"
          onClick={() => {
            clearInk();
            setStatusMsg("اتّبع النقط واكتب بإصبعك أو الماوس");
          }}
          className="tactile-btn tactile-btn-soft min-h-[52px] px-4 py-2.5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Eraser className="w-4 h-4 text-[#C44A20]" />
          <span>امسح 🧽</span>
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !showGuide;
            setShowGuide(next);
            drawGuide(effectiveGlyphRef.current || current.glyph, current.lang, roundDone, next);
          }}
          className="tactile-btn tactile-btn-soft min-h-[52px] px-4 py-2.5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
        >
          {showGuide ? <EyeOff className="w-4 h-4 text-[#5C6370]" /> : <Eye className="w-4 h-4 text-[#2457A7]" />}
          <span>{showGuide ? "إخفاء النقط" : "إظهار النقط"}</span>
        </button>

        {resolvedStrokes && resolvedStrokes.length > 0 && (
          <button
            type="button"
            onClick={playStrokeDemo}
            disabled={animatingStroke}
            className="tactile-btn tactile-btn-teal min-h-[52px] px-5 py-2.5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Eye className="w-4 h-4" />
            <span>شوفني أكتبه 👀</span>
          </button>
        )}

        {failedTries >= 2 && !roundDone && (
          <button
            type="button"
            onClick={() => advanceRound(1)}
            className="tactile-btn tactile-btn-soft min-h-[52px] px-4 py-2.5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-1.5 text-[#5C6370] cursor-pointer"
          >
            <SkipForward className="w-4 h-4" />
            <span>تخطّي</span>
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
