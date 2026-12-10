import fs from "node:fs";
import path from "node:path";
import { createCanvas, GlobalFonts, type SKRSContext2D } from "@napi-rs/canvas";

/** Server-side slide renderer for "فيديو شرح" (1280x720 PNG, Arabic RTL via bundled Cairo font). */
export const SLIDE_W = 1280;
export const SLIDE_H = 720;

export interface SlideContent {
  title: string;
  bullets: string[];
  words: Array<{ en: string; ar: string }>;
  example_en: string;
  example_ar: string;
}

const C = {
  bg: "#FAF6EE",
  card: "#FFFDF9",
  ink: "#1F242B",
  muted: "#5C6370",
  line: "#E4D9C8",
  blue: "#2457A7",
  teal: "#146B5E",
  orange: "#C44A20",
  gold: "#9A6B16",
};
const ACCENTS = [C.blue, C.teal, C.orange, C.gold];

export const AR = "RafeeqArabic";
const AR_BOLD = "RafeeqArabicBold";
const AR_BLACK = "RafeeqArabicBlack";
export const LATIN = "RafeeqLatin";

let fontsReady = false;
export function ensureFonts() {
  if (fontsReady) return;
  const candidates = [
    process.env.RAFEEQ_FONTS_DIR,
    path.join(process.cwd(), "assets", "fonts"),
  ].filter(Boolean) as string[];
  const dir = candidates.find((d) => fs.existsSync(path.join(d, "Cairo-400.ttf")));
  if (!dir) throw new Error("خطوط الفيديو غير موجودة على السيرفر");
  GlobalFonts.registerFromPath(path.join(dir, "Cairo-400.ttf"), AR);
  GlobalFonts.registerFromPath(path.join(dir, "Cairo-700.ttf"), AR_BOLD);
  GlobalFonts.registerFromPath(path.join(dir, "Cairo-800.ttf"), AR_BLACK);
  GlobalFonts.registerFromPath(path.join(dir, "Nunito-800.ttf"), LATIN);
  fontsReady = true;
}

const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
// Emoji / pictographs are not in the bundled fonts: strip them so they never render as boxes.
const EMOJI_RE = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu;

export function cleanSlideText(s: string): string {
  return (s || "").replace(EMOJI_RE, "").replace(/\s+/g, " ").trim();
}

function isArabic(s: string) {
  return ARABIC_RE.test(s);
}

function setFont(ctx: SKRSContext2D, text: string, size: number, weight: "regular" | "bold" | "black") {
  if (isArabic(text)) {
    ctx.font = `${size}px ${weight === "regular" ? AR : weight === "bold" ? AR_BOLD : AR_BLACK}`;
    ctx.direction = "rtl";
  } else {
    ctx.font = `${size}px ${weight === "regular" ? AR_BOLD : LATIN}`;
    ctx.direction = "ltr";
  }
}

function wrap(ctx: SKRSContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(" ").filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width <= maxWidth || !cur) {
      cur = next;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Draws text inside a box, shrinking the font until it fits. Returns the height used. */
function drawTextBox(
  ctx: SKRSContext2D,
  rawText: string,
  box: { x: number; y: number; w: number; h: number },
  opts: {
    size: number;
    minSize?: number;
    weight?: "regular" | "bold" | "black";
    color?: string;
    align?: "start" | "center" | "right";
    lineHeight?: number;
    maxLines?: number;
  }
): number {
  const text = cleanSlideText(rawText);
  if (!text) return 0;
  const weight = opts.weight || "regular";
  const lh = opts.lineHeight || 1.45;
  let size = opts.size;
  let lines: string[] = [];
  for (; size >= (opts.minSize || 18); size -= 2) {
    setFont(ctx, text, size, weight);
    lines = wrap(ctx, text, box.w);
    if (lines.length * size * lh <= box.h && (!opts.maxLines || lines.length <= opts.maxLines)) break;
  }
  if (size < (opts.minSize || 18)) size = opts.minSize || 18;
  setFont(ctx, text, size, weight);
  lines = wrap(ctx, text, box.w);
  const maxFit = Math.max(1, Math.floor(box.h / (size * lh)));
  if (lines.length > maxFit) {
    lines = lines.slice(0, maxFit);
    lines[maxFit - 1] = lines[maxFit - 1].replace(/\s*\S+$/, "") + "…";
  }
  const rtl = isArabic(text);
  ctx.fillStyle = opts.color || C.ink;
  ctx.textBaseline = "middle";
  let x: number;
  if (opts.align === "center") {
    ctx.textAlign = "center";
    x = box.x + box.w / 2;
  } else if (opts.align === "right") {
    ctx.textAlign = "right";
    x = box.x + box.w;
  } else {
    ctx.textAlign = rtl ? "right" : "left";
    x = rtl ? box.x + box.w : box.x;
  }
  lines.forEach((line, i) => {
    ctx.fillText(line, x, box.y + size * lh * (i + 0.5));
  });
  return lines.length * size * lh;
}

function roundRect(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number, fill: string, stroke?: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function drawBackground(ctx: SKRSContext2D, accent: string) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, SLIDE_W, SLIDE_H);
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(80, 660, 210, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(1230, 40, 140, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawChrome(ctx: SKRSContext2D, lessonTitle: string, index: number, total: number, accent: string) {
  // Header
  drawTextBox(ctx, lessonTitle, { x: 380, y: 26, w: 840, h: 40 }, { size: 22, minSize: 16, weight: "bold", color: C.muted, maxLines: 1, align: "right" });
  roundRect(ctx, 60, 26, 210, 40, 20, accent);
  drawTextBox(ctx, "رفيق المذاكرة", { x: 60, y: 28, w: 210, h: 36 }, { size: 20, weight: "bold", color: C.card, align: "center", maxLines: 1 });
  // Progress bar (fills right-to-left)
  const barW = SLIDE_W - 120;
  roundRect(ctx, 60, 684, barW, 10, 5, "#F2EADB");
  const done = Math.max(0.04, (index + 1) / total);
  roundRect(ctx, 60 + barW * (1 - done), 684, barW * done, 10, 5, accent);
}

function renderCover(ctx: SKRSContext2D, lessonTitle: string, slide: SlideContent, total: number) {
  const accent = C.blue;
  drawBackground(ctx, accent);
  drawChrome(ctx, "", 0, total, accent);
  roundRect(ctx, 520, 170, 240, 52, 26, C.orange);
  drawTextBox(ctx, "فيديو شرح", { x: 520, y: 172, w: 240, h: 48 }, { size: 26, weight: "black", color: C.card, align: "center", maxLines: 1 });
  drawTextBox(ctx, lessonTitle, { x: 120, y: 250, w: 1040, h: 190 }, { size: 72, minSize: 40, weight: "black", align: "center", lineHeight: 1.35 });
  const sub = slide.title && slide.title !== lessonTitle ? slide.title : slide.bullets[0] || "";
  drawTextBox(ctx, sub, { x: 160, y: 450, w: 960, h: 110 }, { size: 34, minSize: 22, weight: "bold", color: C.muted, align: "center" });
  const chips = slide.words.slice(0, 4);
  if (chips.length) {
    const cw = 230;
    const gap = 20;
    const totalW = chips.length * cw + (chips.length - 1) * gap;
    chips.forEach((w, i) => {
      const x = (SLIDE_W + totalW) / 2 - (i + 1) * cw - i * gap; // RTL order
      roundRect(ctx, x, 580, cw, 64, 18, C.card, C.line);
      drawTextBox(ctx, w.en || w.ar, { x: x + 10, y: 588, w: cw - 20, h: 48 }, { size: 28, minSize: 18, weight: "black", color: ACCENTS[i % 4], align: "center", maxLines: 1 });
    });
  }
}

function renderContent(ctx: SKRSContext2D, lessonTitle: string, slide: SlideContent, index: number, total: number) {
  const accent = ACCENTS[index % ACCENTS.length];
  drawBackground(ctx, accent);
  drawChrome(ctx, lessonTitle, index, total, accent);

  // Title with accent bar on the right (RTL)
  roundRect(ctx, 1208, 98, 12, 64, 6, accent);
  drawTextBox(ctx, slide.title, { x: 60, y: 92, w: 1128, h: 76 }, { size: 50, minSize: 30, weight: "black", maxLines: 1, align: "right" });

  const hasExample = !!(slide.example_en || slide.example_ar);
  const top = 196;
  const bottom = hasExample ? 524 : 660;
  const words = slide.words.slice(0, 4);
  const bullets = slide.bullets.slice(0, 3);

  let wordsBox: { x: number; w: number } | null = null;
  let bulletsBox: { x: number; w: number } | null = null;
  if (words.length && bullets.length) {
    bulletsBox = { x: 640, w: 580 };
    wordsBox = { x: 60, w: 550 };
  } else if (words.length) {
    wordsBox = { x: 60, w: 1160 };
  } else if (bullets.length) {
    bulletsBox = { x: 60, w: 1160 };
  }

  if (bulletsBox) {
    const n = bullets.length;
    const slotH = Math.min(120, (bottom - top) / n);
    bullets.forEach((b, i) => {
      const y = top + i * slotH;
      const bx = bulletsBox!.x + bulletsBox!.w - 26;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(bx + 13, y + 26, 11, 0, Math.PI * 2);
      ctx.fill();
      drawTextBox(ctx, b, { x: bulletsBox!.x, y: y + 2, w: bulletsBox!.w - 46, h: slotH - 12 }, { size: 34, minSize: 20, weight: "bold", lineHeight: 1.4 });
    });
  }

  if (wordsBox) {
    const n = words.length;
    const cols = wordsBox.w > 700 ? Math.min(n, n === 4 ? 2 : n) : n > 2 ? 2 : 1;
    const rows = Math.ceil(n / cols);
    const gap = 18;
    const cw = (wordsBox.w - gap * (cols - 1)) / cols;
    const ch = Math.min(170, (bottom - top - gap * (rows - 1)) / rows);
    words.forEach((w, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = wordsBox!.x + wordsBox!.w - (col + 1) * cw - col * gap; // RTL order
      const y = top + row * (ch + gap);
      const color = ACCENTS[(index + i) % ACCENTS.length];
      roundRect(ctx, x, y, cw, ch, 22, C.card, C.line);
      roundRect(ctx, x, y, cw, 10, 5, color);
      if (w.en && w.ar) {
        drawTextBox(ctx, w.en, { x: x + 16, y: y + 16, w: cw - 32, h: ch * 0.5 }, { size: 48, minSize: 22, weight: "black", color, align: "center", maxLines: 1 });
        drawTextBox(ctx, w.ar, { x: x + 16, y: y + 14 + ch * 0.5, w: cw - 32, h: ch * 0.42 }, { size: 32, minSize: 18, weight: "bold", color: C.ink, align: "center", maxLines: 2, lineHeight: 1.3 });
      } else {
        drawTextBox(ctx, w.en || w.ar, { x: x + 16, y: y + 20, w: cw - 32, h: ch - 36 }, { size: 42, minSize: 20, weight: "black", color, align: "center" });
      }
    });
  }

  if (!wordsBox && !bulletsBox && !hasExample) {
    drawTextBox(ctx, slide.title, { x: 120, y: 260, w: 1040, h: 220 }, { size: 64, minSize: 32, weight: "black", color: accent, align: "center" });
  }

  if (hasExample) {
    const y = 542;
    roundRect(ctx, 60, y, 1160, 122, 22, "#FFF6E4", "#EED9AF");
    if (slide.example_en && slide.example_ar) {
      drawTextBox(ctx, slide.example_en, { x: 90, y: y + 10, w: 1100, h: 58 }, { size: 36, minSize: 20, weight: "black", color: C.ink, align: "center", maxLines: 1 });
      drawTextBox(ctx, slide.example_ar, { x: 90, y: y + 66, w: 1100, h: 48 }, { size: 28, minSize: 18, weight: "bold", color: C.gold, align: "center", maxLines: 1 });
    } else {
      drawTextBox(ctx, slide.example_en || slide.example_ar, { x: 90, y: y + 14, w: 1100, h: 94 }, { size: 34, minSize: 20, weight: "bold", align: "center", maxLines: 2 });
    }
  }
}

/** Renders one slide to a PNG buffer. Slide 0 is drawn as a cover. */
export function renderSlidePng(lessonTitle: string, slide: SlideContent, index: number, total: number): Buffer {
  ensureFonts();
  const canvas = createCanvas(SLIDE_W, SLIDE_H);
  const ctx = canvas.getContext("2d");
  if (index === 0) renderCover(ctx, cleanSlideText(lessonTitle), slide, total);
  else renderContent(ctx, cleanSlideText(lessonTitle), slide, index, total);
  return canvas.toBuffer("image/png");
}
