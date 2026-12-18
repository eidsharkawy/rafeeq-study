"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Eraser,
  Eye,
  EyeOff,
  Star,
  Undo2,
  Volume2,
  VolumeX,
  X,
  CaseUpper,
  Hash,
  Moon,
  NotebookPen,
  Palette,
} from "lucide-react";
import { useApp } from "../AppProvider";
import { speakArabic, speakEnglishKg, stopKgAudio } from "@/lib/kg-audio";
import { toArabicIndic } from "@/lib/kg-engine";
import { getStrokesForGlyph } from "@/lib/kg-strokes";
import { playFeedbackSound } from "@/lib/tts";

type StudioTab = "ar_letters" | "en_letters" | "numbers" | "words" | "free";
type ArForm = "isolated" | "initial" | "medial" | "final";
type EnCase = "upper" | "lower";
type NumScript = "ar" | "en";
type PenColor = "rainbow" | string;

interface InkPoint {
  x: number;
  y: number;
}
interface InkStroke {
  color: PenColor;
  width: number;
  points: InkPoint[];
}

interface StudioItem {
  key: string;
  glyph: string;
  displayLabel: string;
  wordHint?: string;
  emoji?: string;
  lang: "ar" | "en";
  speakText: string;
}

const PEN_COLORS: Array<{ id: PenColor; label: string; bg: string }> = [
  { id: "rainbow", label: "قوس قزح", bg: "linear-gradient(135deg, #E53935, #FFD600, #2EAD4B, #1E88E5, #8E24AA)" },
  { id: "#E53935", label: "أحمر", bg: "#E53935" },
  { id: "#1E88E5", label: "أزرق", bg: "#1E88E5" },
  { id: "#2EAD4B", label: "أخضر", bg: "#2EAD4B" },
  { id: "#FF8A00", label: "برتقالي", bg: "#FF8A00" },
  { id: "#8E24AA", label: "بنفسجي", bg: "#8E24AA" },
  { id: "#1F242B", label: "أسود", bg: "#1F242B" },
];

const AR_ITEMS: Array<{ glyph: string; name: string; word: string; emoji: string }> = [
  { glyph: "أ", name: "ألف", word: "أسد", emoji: "🦁" },
  { glyph: "ب", name: "باء", word: "بطة", emoji: "🦆" },
  { glyph: "ت", name: "تاء", word: "تمساح", emoji: "🐊" },
  { glyph: "ث", name: "ثاء", word: "ثعلب", emoji: "🦊" },
  { glyph: "ج", name: "جيم", word: "جمل", emoji: "🐪" },
  { glyph: "ح", name: "حاء", word: "حصان", emoji: "🐴" },
  { glyph: "خ", name: "خاء", word: "خروف", emoji: "🐑" },
  { glyph: "د", name: "دال", word: "دب", emoji: "🐻" },
  { glyph: "ذ", name: "ذال", word: "ذرة", emoji: "🌽" },
  { glyph: "ر", name: "راء", word: "رغيف", emoji: "🥖" },
  { glyph: "ز", name: "زاي", word: "زرافة", emoji: "🦒" },
  { glyph: "س", name: "سين", word: "سمكة", emoji: "🐟" },
  { glyph: "ش", name: "شين", word: "شمس", emoji: "☀️" },
  { glyph: "ص", name: "صاد", word: "صاروخ", emoji: "🚀" },
  { glyph: "ض", name: "ضاد", word: "ضفدع", emoji: "🐸" },
  { glyph: "ط", name: "طاء", word: "طائرة", emoji: "✈️" },
  { glyph: "ظ", name: "ظاء", word: "ظرف", emoji: "✉️" },
  { glyph: "ع", name: "عين", word: "عنب", emoji: "🍇" },
  { glyph: "غ", name: "غين", word: "غزال", emoji: "🦌" },
  { glyph: "ف", name: "فاء", word: "فيل", emoji: "🐘" },
  { glyph: "ق", name: "قاف", word: "قمر", emoji: "🌙" },
  { glyph: "ك", name: "كاف", word: "كتاب", emoji: "📖" },
  { glyph: "ل", name: "لام", word: "ليمون", emoji: "🍋" },
  { glyph: "م", name: "ميم", word: "موز", emoji: "🍌" },
  { glyph: "ن", name: "نون", word: "نحلة", emoji: "🐝" },
  { glyph: "ه", name: "هاء", word: "هدية", emoji: "🎁" },
  { glyph: "و", name: "واو", word: "وردة", emoji: "🌹" },
  { glyph: "ي", name: "ياء", word: "يد", emoji: "✋" },
];

const EN_ITEMS: Array<{ upper: string; lower: string; name: string; word: string; emoji: string }> = [
  { upper: "A", lower: "a", name: "ay", word: "apple", emoji: "🍎" },
  { upper: "B", lower: "b", name: "bee", word: "ball", emoji: "⚽" },
  { upper: "C", lower: "c", name: "see", word: "cat", emoji: "🐱" },
  { upper: "D", lower: "d", name: "dee", word: "dog", emoji: "🐶" },
  { upper: "E", lower: "e", name: "ee", word: "egg", emoji: "🥚" },
  { upper: "F", lower: "f", name: "eff", word: "fish", emoji: "🐟" },
  { upper: "G", lower: "g", name: "jee", word: "grapes", emoji: "🍇" },
  { upper: "H", lower: "h", name: "aitch", word: "hat", emoji: "👒" },
  { upper: "I", lower: "i", name: "eye", word: "ice", emoji: "🧊" },
  { upper: "J", lower: "j", name: "jay", word: "juice", emoji: "🧃" },
  { upper: "K", lower: "k", name: "kay", word: "key", emoji: "🔑" },
  { upper: "L", lower: "l", name: "ell", word: "lion", emoji: "🦁" },
  { upper: "M", lower: "m", name: "em", word: "moon", emoji: "🌙" },
  { upper: "N", lower: "n", name: "en", word: "nose", emoji: "👃" },
  { upper: "O", lower: "o", name: "oh", word: "orange", emoji: "🍊" },
  { upper: "P", lower: "p", name: "pee", word: "pig", emoji: "🐷" },
  { upper: "Q", lower: "q", name: "cue", word: "queen", emoji: "👸" },
  { upper: "R", lower: "r", name: "ar", word: "rabbit", emoji: "🐰" },
  { upper: "S", lower: "s", name: "ess", word: "sun", emoji: "☀️" },
  { upper: "T", lower: "t", name: "tee", word: "tree", emoji: "🌳" },
  { upper: "U", lower: "u", name: "you", word: "umbrella", emoji: "☂️" },
  { upper: "V", lower: "v", name: "vee", word: "van", emoji: "🚐" },
  { upper: "W", lower: "w", name: "double you", word: "whale", emoji: "🐋" },
  { upper: "X", lower: "x", name: "ex", word: "fox", emoji: "🦊" },
  { upper: "Y", lower: "y", name: "why", word: "yellow", emoji: "💛" },
  { upper: "Z", lower: "z", name: "zee", word: "zebra", emoji: "🦓" },
];

const WORDS_ITEMS: Array<{ text: string; emoji: string; lang: "ar" | "en" }> = [
  { text: "أب", emoji: "👨", lang: "ar" },
  { text: "أم", emoji: "👩", lang: "ar" },
  { text: "أسد", emoji: "🦁", lang: "ar" },
  { text: "بطة", emoji: "🦆", lang: "ar" },
  { text: "بيت", emoji: "🏠", lang: "ar" },
  { text: "قمر", emoji: "🌙", lang: "ar" },
  { text: "شمس", emoji: "☀️", lang: "ar" },
  { text: "قطة", emoji: "🐱", lang: "ar" },
  { text: "cat", emoji: "🐱", lang: "en" },
  { text: "dog", emoji: "🐶", lang: "en" },
  { text: "sun", emoji: "☀️", lang: "en" },
  { text: "hat", emoji: "👒", lang: "en" },
  { text: "moon", emoji: "🌙", lang: "en" },
  { text: "star", emoji: "⭐", lang: "en" },
];

const AR_NUM_WORDS = [
  "صفر", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة", "عشرة",
  "أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر", "خمسة عشر", "ستة عشر", "سبعة عشر", "ثمانية عشر", "تسعة عشر", "عشرون",
];

function buildMask(
  glyph: string,
  lang: "ar" | "en",
  maskW: number,
  maskH: number,
  isWord: boolean
): Uint8Array {
  const off = document.createElement("canvas");
  off.width = maskW;
  off.height = maskH;
  const ctx = off.getContext("2d");
  const mask = new Uint8Array(maskW * maskH);
  if (!ctx || !glyph) return mask;

  ctx.clearRect(0, 0, maskW, maskH);
  ctx.fillStyle = "#000000";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const fontFamily =
    lang === "en"
      ? 'var(--font-jakarta), "Plus Jakarta Sans", Arial, sans-serif'
      : 'var(--font-cairo), Cairo, Arial, sans-serif';
  const fontSize = isWord ? Math.round(maskH * 0.62) : Math.round(maskH * 0.72);
  ctx.font = `700 ${fontSize}px ${fontFamily}`;
  ctx.fillText(glyph, maskW / 2, maskH / 2 + (lang === "ar" ? 2 : 0));

  const img = ctx.getImageData(0, 0, maskW, maskH).data;
  for (let i = 0; i < maskW * maskH; i++) {
    if (img[i * 4 + 3] > 30) mask[i] = 1;
  }
  return mask;
}

function dilateRect(src: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  const dst = new Uint8Array(w * h);
  const r2 = radius * radius;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!src[y * w + x]) continue;
      for (let dy = -radius; dy <= radius; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > r2) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          dst[ny * w + nx] = 1;
        }
      }
    }
  }
  return dst;
}

function renderInk(
  canvas: HTMLCanvasElement,
  w: number,
  h: number,
  strokes: InkStroke[],
  active: InkStroke | null
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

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

export function KgHandwritingStudio() {
  const searchParams = useSearchParams();
  const requestedLib = searchParams.get("library") || "";
  const { authLoaded, activeChild, settings, soundMuted } = useApp();

  const [gateStatus, setGateStatus] = useState<"loading" | "ready" | "notfound" | "error">("loading");
  const [grade, setGrade] = useState<"KG1" | "KG2">("KG1");
  const [isPreview, setIsPreview] = useState(false);

  const [tab, setTab] = useState<StudioTab>("ar_letters");
  const [arForm, setArForm] = useState<ArForm>("isolated");
  const [enCase, setEnCase] = useState<EnCase>("upper");
  const [numScript, setNumScript] = useState<NumScript>("ar");
  const [itemIdx, setItemIdx] = useState(0);

  const [penColor, setPenColor] = useState<PenColor>("rainbow");
  const [wideBrush, setWideBrush] = useState(false);
  const [showGuide, setShowGuide] = useState(true);
  const [strokeCount, setStrokeCount] = useState(0);
  const [completedKeys, setCompletedKeys] = useState<string[]>([]);
  const [hydratedStorageKey, setHydratedStorageKey] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState("ارسم بإصبعك على الشاشة أو بالماوس ✍️");
  const [justSolved, setJustSolved] = useState(false);
  const [animating, setAnimating] = useState(false);

  const [showNoVoiceBanner, setShowNoVoiceBanner] = useState(false);
  const [noVoiceDismissed, setNoVoiceDismissed] = useState(false);

  const [boardSize, setBoardSize] = useState<{ w: number; h: number }>({ w: 340, h: 340 });

  const demoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const strokesRef = useRef<InkStroke[]>([]);
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const evalTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);
  const effectiveGlyphRef = useRef<string>("");
  const maskRef = useRef<{ mask: Uint8Array; dilated: Uint8Array; w: number; h: number } | null>(null);
  const showGuideRef = useRef(showGuide);
  useEffect(() => {
    showGuideRef.current = showGuide;
  }, [showGuide]);

  useEffect(() => {
    if (!authLoaded) return;
    let alive = true;
    const qs =
      requestedLib === "lib:kg1" || requestedLib === "lib:kg2"
        ? `?library=${encodeURIComponent(requestedLib)}`
        : "";
    fetch(`/api/kg${qs}`, { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 404) {
          if (alive) setGateStatus("notfound");
          return null;
        }
        if (!r.ok) {
          if (alive) setGateStatus("error");
          return null;
        }
        return (await r.json()) as { grade?: "KG1" | "KG2"; isPreview?: boolean };
      })
      .then((j) => {
        if (!alive || !j) return;
        if (j.grade) setGrade(j.grade);
        setIsPreview(Boolean(j.isPreview));
        setGateStatus("ready");
      })
      .catch(() => {
        if (alive) setGateStatus("error");
      });
    return () => {
      alive = false;
      stopKgAudio();
    };
  }, [authLoaded, requestedLib]);

  const writeStorageKey =
    gateStatus === "ready"
      ? `rafeeq:kg-write:${activeChild?.id || (isPreview ? "preview" : "guest")}:${grade}`
      : null;

  const [prevWriteKey, setPrevWriteKey] = useState<string | null>(null);
  if (writeStorageKey && prevWriteKey !== writeStorageKey) {
    setPrevWriteKey(writeStorageKey);
    try {
      const raw = window.localStorage.getItem(writeStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setCompletedKeys(
        Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === "string") : []
      );
    } catch {
      setCompletedKeys([]);
    }
    setHydratedStorageKey(writeStorageKey);
  }

  useEffect(() => {
    if (!writeStorageKey || hydratedStorageKey !== writeStorageKey) return;
    try {
      window.localStorage.setItem(writeStorageKey, JSON.stringify(completedKeys));
    } catch {
      // ignore storage quota / private mode
    }
  }, [completedKeys, writeStorageKey, hydratedStorageKey]);

  const items: StudioItem[] = useMemo(() => {
    if (tab === "ar_letters") {
      return AR_ITEMS.map((a) => {
        const joined =
          arForm === "initial"
            ? `${a.glyph}\u200D`
            : arForm === "medial"
              ? `\u200D${a.glyph}\u200D`
              : arForm === "final"
                ? `\u200D${a.glyph}`
                : a.glyph;
        return {
          key: `ar:${a.glyph}:${arForm}`,
          glyph: joined,
          displayLabel: `${a.name} — ${a.word}`,
          wordHint: a.word,
          emoji: a.emoji,
          lang: "ar",
          speakText: `${a.name}، ${a.word}`,
        };
      });
    }
    if (tab === "en_letters") {
      return EN_ITEMS.map((e) => ({
        key: `en:${e.upper}:${enCase}`,
        glyph: enCase === "upper" ? e.upper : e.lower,
        displayLabel: `${e.upper} ${e.lower} — ${e.word}`,
        wordHint: e.word,
        emoji: e.emoji,
        lang: "en",
        speakText: `${e.name}, ${e.word}`,
      }));
    }
    if (tab === "numbers") {
      const maxN = grade === "KG2" ? 20 : 10;
      return Array.from({ length: maxN + 1 }, (_, n) => {
        const g = numScript === "ar" ? toArabicIndic(n) : String(n);
        return {
          key: `num:${n}:${numScript}`,
          glyph: g,
          displayLabel: `${AR_NUM_WORDS[n]} (${toArabicIndic(n)} = ${n})`,
          wordHint: AR_NUM_WORDS[n],
          lang: "ar",
          speakText: AR_NUM_WORDS[n],
        };
      });
    }
    if (tab === "words") {
      return WORDS_ITEMS.map((w) => ({
        key: `w:${w.text}`,
        glyph: w.text,
        displayLabel: w.text,
        emoji: w.emoji,
        lang: w.lang,
        speakText: w.text,
      }));
    }
    return [
      {
        key: "free-board",
        glyph: "",
        displayLabel: "سبورة حرة للكتابة والرسم",
        lang: "ar",
        speakText: "",
      },
    ];
  }, [tab, arForm, enCase, numScript, grade]);

  const safeIdx = Math.min(itemIdx, Math.max(0, items.length - 1));
  const current = items[safeIdx];
  const isWideCanvas = tab === "words" || tab === "free";

  useEffect(() => {
    const update = () => {
      if (isWideCanvas) {
        const w = Math.min(Math.floor(window.innerWidth * 0.94), 520);
        setBoardSize({ w: Math.max(280, w), h: 260 });
      } else {
        const byHeight = window.innerWidth < 1024 ? Math.floor(window.innerHeight * 0.44) : 400;
        const s = Math.min(Math.floor(window.innerWidth * 0.9), 400, byHeight);
        setBoardSize({ w: Math.max(220, s), h: Math.max(220, s) });
      }
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [isWideCanvas]);

  const speakCurrent = useCallback(() => {
    if (!current || !current.speakText || soundMuted) return;
    if (current.lang === "en") {
      speakEnglishKg(current.speakText, { accent: settings.ttsAccent, slow: true, enabled: !soundMuted });
    } else {
      void speakArabic(current.speakText, { enabled: !soundMuted }).then((r) => {
        if (r.noArabicVoice) setShowNoVoiceBanner(true);
      });
    }
  }, [current, soundMuted, settings.ttsAccent]);

  const drawGuide = useCallback(
    (glyph: string, lang: "ar" | "en", filled: boolean, visible: boolean) => {
      const demo = demoCanvasRef.current;
      if (!demo) return;
      const ctx = demo.getContext("2d");
      if (!ctx) return;
      const { w, h } = boardSize;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      demo.width = w * dpr;
      demo.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Ruled school notebook lines
      ctx.save();
      ctx.strokeStyle = "#E4D9C8";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      [0.25, 0.5, 0.78].forEach((ratio) => {
        ctx.beginPath();
        ctx.moveTo(18, h * ratio);
        ctx.lineTo(w - 18, h * ratio);
        ctx.stroke();
      });
      ctx.restore();

      if (!glyph || (!visible && !filled)) return;

      const fontFamily =
        lang === "en"
          ? 'var(--font-jakarta), "Plus Jakarta Sans", Arial, sans-serif'
          : 'var(--font-cairo), Cairo, Arial, sans-serif';
      const fontSize = isWideCanvas
        ? Math.min(Math.round(h * 0.56), Math.round(w / Math.max(2, glyph.length * 0.75)))
        : Math.round(h * 0.62);

      ctx.save();
      ctx.font = `800 ${fontSize}px ${fontFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const cx = w / 2;
      const cy = h / 2 + (lang === "ar" ? 6 : 0);

      if (filled) {
        ctx.fillStyle = "rgba(20, 107, 94, 0.25)";
        ctx.fillText(glyph, cx, cy);
        ctx.strokeStyle = "#146B5E";
        ctx.lineWidth = 4;
        ctx.strokeText(glyph, cx, cy);
      } else {
        ctx.fillStyle = "rgba(31, 36, 43, 0.05)";
        ctx.fillText(glyph, cx, cy);
        ctx.strokeStyle = "rgba(36, 87, 167, 0.45)";
        ctx.lineWidth = 2.5;
        ctx.setLineDash([7, 7]);
        ctx.strokeText(glyph, cx, cy);
      }
      ctx.restore();
    },
    [boardSize, isWideCanvas]
  );

  const clearBoard = useCallback(() => {
    if (evalTimerRef.current) {
      clearTimeout(evalTimerRef.current);
      evalTimerRef.current = null;
    }
    strokesRef.current = [];
    activeStrokeRef.current = null;
    setStrokeCount(0);
    setJustSolved(false);
    if (inkCanvasRef.current) {
      renderInk(inkCanvasRef.current, boardSize.w, boardSize.h, [], null);
    }
  }, [boardSize]);

  const boardResetKey = `${current?.glyph ?? ""}|${current?.lang ?? ""}|${tab}|${gateStatus}|${boardSize.w}x${boardSize.h}|${isWideCanvas ? "w" : "s"}`;
  const [prevBoardKey, setPrevBoardKey] = useState<string | null>(null);
  if (current && gateStatus === "ready" && prevBoardKey !== boardResetKey) {
    setPrevBoardKey(boardResetKey);
    setStrokeCount(0);
    setJustSolved(false);
    setAnimating(false);
    setStatusMsg(
      tab === "free"
        ? "ارسم واكتب أي حاجة تحبها بحرية 🎨"
        : "ارسم بإصبعك على الشاشة أو بالماوس ✍️"
    );
  }

  useEffect(() => {
    if (!current || gateStatus !== "ready") return;
    let alive = true;
    if (evalTimerRef.current) {
      clearTimeout(evalTimerRef.current);
      evalTimerRef.current = null;
    }
    strokesRef.current = [];
    activeStrokeRef.current = null;
    if (inkCanvasRef.current) {
      renderInk(inkCanvasRef.current, boardSize.w, boardSize.h, [], null);
    }
    if (rafRef.current) cancelAnimationFrame(rafRef.current);

    if (tab === "free") {
      effectiveGlyphRef.current = "";
      maskRef.current = null;
      drawGuide("", "ar", false, false);
      return;
    }

    void (async () => {
      try {
        if (typeof document !== "undefined" && document.fonts) {
          await document.fonts.ready;
        }
      } catch {
        // ignore
      }
      if (!alive) return;

      const maskW = isWideCanvas ? 96 : 64;
      const maskH = isWideCanvas ? 48 : 64;
      let glyph = current.glyph;
      let mask = buildMask(glyph, current.lang, maskW, maskH, tab === "words");
      let ones = mask.reduce((acc, v) => acc + v, 0);

      if (ones < maskW * maskH * 0.01 && glyph.includes("\u200D")) {
        const stripped = glyph.replace(/\u200D/g, "");
        const alt = buildMask(stripped, current.lang, maskW, maskH, tab === "words");
        const altOnes = alt.reduce((a, v) => a + v, 0);
        if (altOnes >= ones) {
          glyph = stripped;
          mask = alt;
          ones = altOnes;
        }
      }

      effectiveGlyphRef.current = glyph;
      maskRef.current =
        ones >= 10
          ? { mask, dilated: dilateRect(mask, maskW, maskH, isWideCanvas ? 3 : 4), w: maskW, h: maskH }
          : null;
      drawGuide(glyph, current.lang, false, showGuideRef.current);
    })();

    return () => {
      alive = false;
      if (evalTimerRef.current) clearTimeout(evalTimerRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [current, gateStatus, tab, isWideCanvas, boardSize, drawGuide]);

  const evaluateWriting = useCallback(() => {
    if (tab === "free" || justSolved || !current || strokesRef.current.length === 0) return;
    const m = maskRef.current;
    const ink = inkCanvasRef.current;
    if (!m || !ink) return;

    const small = document.createElement("canvas");
    small.width = m.w;
    small.height = m.h;
    const sctx = small.getContext("2d");
    if (!sctx) return;
    sctx.drawImage(ink, 0, 0, m.w, m.h);
    const data = sctx.getImageData(0, 0, m.w, m.h).data;

    const inkMask = new Uint8Array(m.w * m.h);
    let inkTotal = 0;
    for (let i = 0; i < m.w * m.h; i++) {
      if (data[i * 4 + 3] > 28) {
        inkMask[i] = 1;
        inkTotal += 1;
      }
    }
    if (inkTotal < 8) return;

    const dilatedInk = dilateRect(inkMask, m.w, m.h, isWideCanvas ? 3 : 4);
    let glyphTotal = 0;
    let glyphCovered = 0;
    let stray = 0;
    for (let i = 0; i < m.w * m.h; i++) {
      if (m.mask[i]) {
        glyphTotal += 1;
        if (dilatedInk[i]) glyphCovered += 1;
      }
      if (inkMask[i] && !m.dilated[i]) stray += 1;
    }

    const cov = glyphTotal > 0 ? glyphCovered / glyphTotal : 0;
    const strayRatio = inkTotal > 0 ? stray / inkTotal : 1;
    const minCov = tab === "words" ? 0.58 : grade === "KG1" ? 0.68 : 0.76;

    if (cov >= minCov && strayRatio <= 0.4) {
      setJustSolved(true);
      setStatusMsg("ممتاز! خطك جميل ✨");
      drawGuide(effectiveGlyphRef.current || current.glyph, current.lang, true, true);
      playFeedbackSound("correct", !soundMuted);
      speakCurrent();
      setCompletedKeys((prev) => (prev.includes(current.key) ? prev : [...prev, current.key]));
    } else {
      setStatusMsg("كمّل 👆");
    }
  }, [tab, justSolved, current, isWideCanvas, grade, drawGuide, soundMuted, speakCurrent]);

  const getPt = (e: React.PointerEvent<HTMLCanvasElement>): InkPoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * boardSize.w,
      y: ((e.clientY - rect.top) / rect.height) * boardSize.h,
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (activePointerId.current !== null) return;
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
    const base = Math.min(boardSize.w, boardSize.h);
    const width = Math.max(10, Math.round(base * (wideBrush ? 0.1 : 0.075)));
    activeStrokeRef.current = { color: penColor, width, points: [getPt(e)] };
    if (inkCanvasRef.current) {
      renderInk(inkCanvasRef.current, boardSize.w, boardSize.h, strokesRef.current, activeStrokeRef.current);
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerId.current !== e.pointerId || !activeStrokeRef.current) return;
    e.preventDefault();
    activeStrokeRef.current.points.push(getPt(e));
    if (inkCanvasRef.current) {
      renderInk(inkCanvasRef.current, boardSize.w, boardSize.h, strokesRef.current, activeStrokeRef.current);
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
        renderInk(inkCanvasRef.current, boardSize.w, boardSize.h, strokesRef.current, null);
      }
    }
    if (tab !== "free" && !justSolved) {
      if (evalTimerRef.current) clearTimeout(evalTimerRef.current);
      evalTimerRef.current = setTimeout(() => {
        evaluateWriting();
      }, 600);
    }
  };

  const undoLast = () => {
    if (strokesRef.current.length === 0) return;
    strokesRef.current = strokesRef.current.slice(0, -1);
    setStrokeCount(strokesRef.current.length);
    setJustSolved(false);
    if (inkCanvasRef.current) {
      renderInk(inkCanvasRef.current, boardSize.w, boardSize.h, strokesRef.current, null);
    }
    if (current && tab !== "free") {
      drawGuide(effectiveGlyphRef.current || current.glyph, current.lang, false, showGuide);
    }
  };

  const strokesForCurrent = useMemo(() => {
    if (!current || isWideCanvas) return undefined;
    return getStrokesForGlyph(current.glyph);
  }, [current, isWideCanvas]);

  const playDemo = () => {
    if (!strokesForCurrent || strokesForCurrent.length === 0 || animating || !current) return;
    const demo = demoCanvasRef.current;
    if (!demo) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const { w, h } = boardSize;
    const scaleX = (v: number) => (v / 100) * (w * 0.68) + w * 0.16;
    const scaleY = (v: number) => (v / 100) * (h * 0.68) + h * 0.16;

    const drawStarts = (ctx: CanvasRenderingContext2D) => {
      strokesForCurrent.forEach((line, idx) => {
        const [sx, sy] = line[0];
        const x = scaleX(sx);
        const y = scaleY(sy);
        ctx.save();
        ctx.fillStyle = "#C44A20";
        ctx.beginPath();
        ctx.arc(x, y, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#FFFDF9";
        ctx.font = "bold 12px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(idx + 1), x, y + 0.5);
        ctx.restore();
      });
    };

    if (reducedMotion) {
      drawGuide(effectiveGlyphRef.current || current.glyph, current.lang, false, showGuide);
      const ctx = demo.getContext("2d");
      if (ctx) drawStarts(ctx);
      return;
    }

    setAnimating(true);
    let sIdx = 0;
    const perStrokeMs = 1400;
    let startTs = performance.now();

    const step = (now: number) => {
      const ctx = demo.getContext("2d");
      if (!ctx || sIdx >= strokesForCurrent.length) {
        drawGuide(effectiveGlyphRef.current || current.glyph, current.lang, justSolved, showGuide);
        setAnimating(false);
        return;
      }

      drawGuide(effectiveGlyphRef.current || current.glyph, current.lang, justSolved, showGuide);
      drawStarts(ctx);

      const t = Math.min(1, (now - startTs) / perStrokeMs);
      const line = strokesForCurrent[sIdx];
      const segs = Math.max(1, line.length - 1);
      const f = t * segs;
      const segIdx = Math.min(segs - 1, Math.floor(f));
      const localT = f - segIdx;
      const [x1, y1] = line[segIdx];
      const [x2, y2] = line[Math.min(line.length - 1, segIdx + 1)];
      const px = scaleX(x1 + (x2 - x1) * localT);
      const py = scaleY(y1 + (y2 - y1) * localT);
      const ang = Math.atan2(scaleY(y2) - scaleY(y1), scaleX(x2) - scaleX(x1));

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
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
        startTs = now;
      }
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  };

  if (gateStatus === "loading") {
    return (
      <div className="tactile-card rounded-3xl p-8 text-center font-extrabold text-[#5C6370]">
        جاري تجهيز سبورة الكتابة... ✍️
      </div>
    );
  }

  if (gateStatus === "notfound" || gateStatus === "error") {
    return (
      <div className="tactile-card rounded-3xl p-8 text-center space-y-4">
        <div className="text-5xl">🦉</div>
        <h1 className="text-xl font-extrabold text-[#1F242B]">
          {gateStatus === "notfound" ? "غير موجود" : "تعذر فتح سبورة الكتابة"}
        </h1>
        <Link
          href="/"
          className="tactile-btn tactile-btn-soft inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-sm font-extrabold"
        >
          <ArrowRight className="w-4 h-4" />
          <span>رجوع للرئيسية</span>
        </Link>
      </div>
    );
  }

  const hasPreviewQuery = Boolean(requestedLib);
  void hasPreviewQuery;

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Header */}
      <div className="tactile-card rounded-3xl p-5 bg-gradient-to-l from-[#FFFDF9] to-[#FAF1DC] border-2 border-[#E6A817]/35 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#1F242B] flex items-center gap-2">
                <NotebookPen className="w-6 h-6 text-[#146B5E] shrink-0" aria-hidden="true" />
                سبورة تعلّم الكتابة بخط اليد ({grade})
              </h1>
              <p className="text-xs sm:text-sm font-bold text-[#5C6370]">
                اكتب وارسم بإصبعك على التابلت والموبايل أو بالماوس على الكمبيوتر
              </p>
            </div>
          </div>

          <div className="px-4 py-2 rounded-2xl bg-[#FFFDF9] border border-[#E4D9C8] inline-flex items-center gap-1.5 text-sm font-extrabold text-[#B87D00]">
            <Star className="w-5 h-5 fill-[#E6A817] text-[#E6A817]" />
            <span>{completedKeys.length}</span>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap gap-2">
            {(
            [
              { id: "ar_letters", label: "حروف عربي", Icon: Moon },
              { id: "en_letters", label: "حروف إنجليزي", Icon: CaseUpper },
              { id: "numbers", label: "أرقام", Icon: Hash },
              { id: "words", label: "كلمات", Icon: NotebookPen },
              { id: "free", label: "سبورة حرة", Icon: Palette },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setItemIdx(0);
              }}
              aria-pressed={tab === t.id}
              className={`min-h-[48px] px-4 py-2 rounded-2xl text-xs sm:text-sm font-extrabold cursor-pointer transition-colors inline-flex items-center gap-2 ${
                tab === t.id
                  ? "bg-[#146B5E] text-[#FFFDF9]"
                  : "bg-[#FFFDF9] border border-[#E4D9C8] text-[#1F242B]"
              }`}
            >
              <t.Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              {t.label}
            </button>
          ))}
        </div>

        {/* Sub-mode toggles */}
        {tab === "ar_letters" && grade === "KG2" && (
          <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold">
            <span className="text-[#5C6370]">شكل الحرف:</span>
            {(
              [
                { id: "isolated", label: "منفرد" },
                { id: "initial", label: "أول الكلمة" },
                { id: "medial", label: "وسط الكلمة" },
                { id: "final", label: "آخر الكلمة" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setArForm(f.id)}
                className={`px-3 py-1.5 rounded-xl cursor-pointer ${
                  arForm === f.id ? "bg-[#2457A7] text-[#FFFDF9]" : "bg-[#FAF6EE] border border-[#E4D9C8] text-[#5C6370]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}

        {tab === "en_letters" && (
          <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold">
            <button
              type="button"
              onClick={() => setEnCase("upper")}
              className={`px-4 py-1.5 rounded-xl cursor-pointer ${
                enCase === "upper" ? "bg-[#2457A7] text-[#FFFDF9]" : "bg-[#FAF6EE] border border-[#E4D9C8] text-[#5C6370]"
              }`}
            >
              كبير (A B C)
            </button>
            <button
              type="button"
              onClick={() => setEnCase("lower")}
              className={`px-4 py-1.5 rounded-xl cursor-pointer ${
                enCase === "lower" ? "bg-[#2457A7] text-[#FFFDF9]" : "bg-[#FAF6EE] border border-[#E4D9C8] text-[#5C6370]"
              }`}
            >
              صغير (a b c)
            </button>
          </div>
        )}

        {tab === "numbers" && (
          <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold">
            <button
              type="button"
              onClick={() => setNumScript("ar")}
              className={`px-4 py-1.5 rounded-xl cursor-pointer ${
                numScript === "ar" ? "bg-[#2457A7] text-[#FFFDF9]" : "bg-[#FAF6EE] border border-[#E4D9C8] text-[#5C6370]"
              }`}
            >
              أرقام عربية (٠ ١ ٢)
            </button>
            <button
              type="button"
              onClick={() => setNumScript("en")}
              className={`px-4 py-1.5 rounded-xl cursor-pointer ${
                numScript === "en" ? "bg-[#2457A7] text-[#FFFDF9]" : "bg-[#FAF6EE] border border-[#E4D9C8] text-[#5C6370]"
              }`}
            >
              أرقام إنجليزية (0 1 2)
            </button>
          </div>
        )}
      </div>

      {showNoVoiceBanner && !noVoiceDismissed && (
        <div className="rounded-2xl px-4 py-2.5 bg-[#E6A817]/15 border border-[#E6A817]/40 flex items-center justify-between gap-3 text-xs sm:text-sm font-bold text-[#6E4900]">
          <span className="inline-flex items-center gap-2">
            <VolumeX className="w-4 h-4 shrink-0" />
            <span>🔇 الصوت العربي غير متاح على الجهاز — الكتابة والرسم شغالين بالكامل!</span>
          </span>
          <button
            type="button"
            onClick={() => setNoVoiceDismissed(true)}
            aria-label="إغلاق التنبيه"
            className="p-1 rounded-lg hover:bg-[#E6A817]/20 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Whiteboard Card */}
      <div className="tactile-card rounded-3xl p-4 sm:p-6 bg-[#FFFDF9] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            {current?.emoji && <span className="text-4xl leading-none">{current.emoji}</span>}
            <div>
              <div
                className={`text-lg sm:text-xl font-extrabold text-[#1F242B] ${
                  current?.lang === "en" ? "font-english" : ""
                }`}
                dir={current?.lang === "en" && tab === "words" ? "ltr" : "rtl"}
              >
                {current?.displayLabel}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {tab !== "free" && (
              <>
                <button
                  type="button"
                  onClick={speakCurrent}
                  aria-label="اسمع النطق"
                  className="tactile-btn tactile-btn-soft min-h-[48px] min-w-[48px] px-3 rounded-2xl inline-flex items-center justify-center text-[#2457A7] cursor-pointer"
                >
                  <Volume2 className="w-5 h-5" />
                </button>
                <span className="px-3 py-1 rounded-full bg-[#F2EADB] text-xs font-extrabold text-[#5C6370]">
                  {safeIdx + 1} / {items.length}
                </span>
              </>
            )}
          </div>
        </div>

        <p className={`text-center text-sm sm:text-base font-extrabold ${justSolved ? "text-[#146B5E]" : "text-[#C44A20]"}`}>
          {statusMsg}
        </p>

        {/* Pen color & size picker */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          {PEN_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setPenColor(c.id)}
              aria-label={c.label}
              title={c.label}
              className={`w-11 h-11 rounded-full border-[3px] cursor-pointer transition-transform ${
                penColor === c.id ? "border-[#1F242B] scale-110 shadow" : "border-[#E4D9C8]"
              }`}
              style={{ background: c.bg }}
            />
          ))}
          <button
            type="button"
            onClick={() => setWideBrush((w) => !w)}
            className="tactile-btn tactile-btn-soft min-h-[44px] px-3.5 rounded-2xl text-xs font-extrabold cursor-pointer"
          >
            {wideBrush ? "قلم: عريض 🖌️" : "قلم: عادي ✏️"}
          </button>
        </div>

        {/* Drawing Canvas */}
        <div className="flex justify-center">
          <div
            className="relative rounded-3xl bg-[#FFFDF9] border-2 border-[#E4D9C8] shadow-inner overflow-hidden select-none touch-none"
            style={{ width: boardSize.w, height: boardSize.h, touchAction: "none" }}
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

        {/* Action Controls */}
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {tab !== "free" && (
            <button
              type="button"
              disabled={safeIdx === 0}
              onClick={() => setItemIdx((i) => Math.max(0, i - 1))}
              className="tactile-btn tactile-btn-soft min-h-[52px] px-4 rounded-2xl text-sm font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <ArrowRight className="w-4 h-4" />
              <span>السابق</span>
            </button>
          )}

          <button
            type="button"
            onClick={undoLast}
            disabled={strokeCount === 0}
            className="tactile-btn tactile-btn-soft min-h-[52px] px-4 rounded-2xl text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
          >
            <Undo2 className="w-4 h-4 text-[#2457A7]" />
            <span>تراجع ↩</span>
          </button>

          <button
            type="button"
            onClick={() => {
              clearBoard();
              if (current && tab !== "free") {
                drawGuide(effectiveGlyphRef.current || current.glyph, current.lang, false, showGuide);
              }
              setStatusMsg(
                tab === "free"
                  ? "ارسم واكتب أي حاجة تحبها بحرية 🎨"
                  : "ارسم بإصبعك على الشاشة أو بالماوس ✍️"
              );
            }}
            className="tactile-btn tactile-btn-soft min-h-[52px] px-4 rounded-2xl text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Eraser className="w-4 h-4 text-[#C44A20]" />
            <span>امسح 🧽</span>
          </button>

          {tab !== "free" && (
            <button
              type="button"
              onClick={() => {
                const next = !showGuide;
                setShowGuide(next);
                if (current) {
                  drawGuide(effectiveGlyphRef.current || current.glyph, current.lang, justSolved, next);
                }
              }}
              className="tactile-btn tactile-btn-soft min-h-[52px] px-4 rounded-2xl text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {showGuide ? <EyeOff className="w-4 h-4 text-[#5C6370]" /> : <Eye className="w-4 h-4 text-[#2457A7]" />}
              <span>{showGuide ? "إخفاء النقط" : "إظهار النقط"}</span>
            </button>
          )}

          {strokesForCurrent && strokesForCurrent.length > 0 && (
            <button
              type="button"
              onClick={playDemo}
              disabled={animating}
              className="tactile-btn tactile-btn-teal min-h-[52px] px-5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Eye className="w-4 h-4" />
              <span>شوفني أكتبه 👀</span>
            </button>
          )}

          {tab !== "free" && (
            <button
              type="button"
              disabled={safeIdx >= items.length - 1}
              onClick={() => setItemIdx((i) => Math.min(items.length - 1, i + 1))}
              className="tactile-btn tactile-btn-primary min-h-[52px] px-5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <span>التالي</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Interactive Picker Grid */}
      {tab !== "free" && (
        <div className="tactile-card rounded-3xl p-4 sm:p-5 bg-[#FFFDF9] space-y-2">
          <div className="text-xs font-extrabold text-[#5C6370]">اختار أي حرف أو رقم للتدريب:</div>
          <div className="flex flex-wrap gap-2">
            {items.map((item, idx) => {
              const selected = idx === safeIdx;
              const done = completedKeys.includes(item.key);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setItemIdx(idx)}
                  className={`relative min-h-[52px] min-w-[52px] px-3 rounded-2xl border-2 text-lg font-extrabold flex items-center justify-center cursor-pointer transition-all ${
                    item.lang === "en" ? "font-english" : ""
                  } ${
                    selected
                      ? "border-[#2457A7] bg-[#2457A7] text-[#FFFDF9]"
                      : done
                        ? "border-[#146B5E] bg-[#146B5E]/10 text-[#146B5E]"
                        : "border-[#E4D9C8] bg-[#FAF6EE] text-[#1F242B] hover:border-[#2457A7]"
                  }`}
                  dir={item.lang === "en" ? "ltr" : "rtl"}
                >
                  <span>{item.glyph.replace(/\u200D/g, "")}</span>
                  {done && (
                    <span className="absolute -top-1.5 -right-1.5 text-xs leading-none">⭐</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
