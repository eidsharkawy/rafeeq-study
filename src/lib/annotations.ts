/**
 * Homework page annotations, stored as vector items. Coordinates and sizes are normalised by the
 * page image WIDTH (x, y, width all in "page widths"), so they survive any display/export size.
 * Shared by the browser annotator and the server exporter (both speak Canvas 2D).
 */

export type PenColor = "#1F242B" | "#2457A7" | "#C93B3B" | "#146B5E";
export const PEN_COLORS: PenColor[] = ["#1F242B", "#2457A7", "#C93B3B", "#146B5E"];
export const HIGHLIGHT_COLOR = "#F5C518";

export interface StrokeItem {
  t: "pen" | "hl";
  c: string;
  w: number;
  p: number[];
}

export interface TextItem {
  t: "text";
  c: string;
  s: number;
  x: number;
  y: number;
  text: string;
}

export type AnnItem = StrokeItem | TextItem;

export interface HomeworkAnnotations {
  v: 1;
  pages: Record<string, AnnItem[]>;
}

export const MAX_ANNOTATION_BYTES = 1_500_000;
export const TEXT_FONT = "RafeeqArabic, Cairo, 'Noto Naskh Arabic', sans-serif";

const COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const clampNum = (n: unknown, lo: number, hi: number) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
};
const r4 = (n: number) => Math.round(n * 10000) / 10000;

/** Validate + normalise untrusted annotation JSON (drops anything malformed). */
export function sanitizeAnnotations(raw: unknown, pageCount: number): HomeworkAnnotations {
  const out: HomeworkAnnotations = { v: 1, pages: {} };
  const pages = (raw as { pages?: Record<string, unknown> } | null)?.pages;
  if (!pages || typeof pages !== "object") return out;
  for (const [key, list] of Object.entries(pages)) {
    const idx = Number(key);
    if (!Number.isInteger(idx) || idx < 0 || idx >= pageCount || !Array.isArray(list)) continue;
    const items: AnnItem[] = [];
    for (const it of list.slice(0, 3000)) {
      const o = it as Record<string, unknown>;
      const c = typeof o.c === "string" && COLOR_RE.test(o.c) ? o.c : "#1F242B";
      if ((o.t === "pen" || o.t === "hl") && Array.isArray(o.p)) {
        const p = (o.p as unknown[]).slice(0, 4000).map((n) => r4(clampNum(n, -0.5, 3)));
        if (p.length < 2 || p.length % 2) continue;
        items.push({ t: o.t, c, w: r4(clampNum(o.w, 0.0005, 0.08)), p });
      } else if (o.t === "text" && typeof o.text === "string" && o.text.trim()) {
        items.push({
          t: "text",
          c,
          s: r4(clampNum(o.s, 0.01, 0.12)),
          x: r4(clampNum(o.x, -0.5, 1.5)),
          y: r4(clampNum(o.y, -0.5, 3)),
          text: o.text.slice(0, 500),
        });
      }
    }
    if (items.length) out.pages[String(idx)] = items;
  }
  return out;
}

export function hasAnnotations(a: HomeworkAnnotations | null | undefined): boolean {
  return !!a && Object.values(a.pages).some((l) => l.length > 0);
}

function isLatinText(text: string): boolean {
  const latin = (text.match(/[A-Za-z0-9]/g) || []).length;
  const arabic = (text.match(/[\u0600-\u06FF]/g) || []).length;
  return latin > arabic;
}

type Ctx2D = {
  save(): void;
  restore(): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
  fillText(text: string, x: number, y: number): void;
  arc(x: number, y: number, r: number, a0: number, a1: number): void;
  fill(): void;
  strokeStyle: unknown;
  fillStyle: unknown;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
  globalAlpha: number;
  globalCompositeOperation: string;
  font: string;
  textBaseline: string;
  textAlign: string;
  direction: string;
};

/** Draw items onto a context whose page width (in px) is `scale`. */
export function drawAnnotationItems(ctx: Ctx2D, items: AnnItem[], scale: number) {
  for (const it of items) {
    ctx.save();
    if (it.t === "text") {
      ctx.fillStyle = it.c;
      ctx.font = `700 ${Math.max(6, it.s * scale)}px ${TEXT_FONT}`;
      ctx.textBaseline = "top";
      ctx.direction = isLatinText(it.text) ? "ltr" : "rtl";
      ctx.textAlign = "left";
      const lh = it.s * scale * 1.3;
      it.text.split("\n").forEach((line, i) => ctx.fillText(line, it.x * scale, it.y * scale + i * lh));
    } else {
      ctx.strokeStyle = it.c;
      ctx.fillStyle = it.c;
      ctx.lineWidth = it.w * scale;
      ctx.lineCap = it.t === "hl" ? "butt" : "round";
      ctx.lineJoin = "round";
      if (it.t === "hl") {
        ctx.globalAlpha = 0.38;
        ctx.globalCompositeOperation = "multiply";
      }
      const p = it.p;
      if (p.length === 2) {
        ctx.beginPath();
        ctx.arc(p[0] * scale, p[1] * scale, (it.w * scale) / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(p[0] * scale, p[1] * scale);
        for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i] * scale, p[i + 1] * scale);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

/** Rough hit test in page-width units (for the stroke eraser). */
export function itemHit(it: AnnItem, x: number, y: number, radius: number, measure?: (t: TextItem) => number): boolean {
  if (it.t === "text") {
    const w = measure ? measure(it) : it.text.length * it.s * 0.55;
    const lines = it.text.split("\n").length;
    return x >= it.x - radius && x <= it.x + w + radius && y >= it.y - radius && y <= it.y + it.s * 1.3 * lines + radius;
  }
  const r = radius + it.w / 2;
  const p = it.p;
  for (let i = 0; i < p.length; i += 2) {
    const ax = p[i];
    const ay = p[i + 1];
    const bx = i + 2 < p.length ? p[i + 2] : ax;
    const by = i + 2 < p.length ? p[i + 3] : ay;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const tt = len2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
    const cx = ax + tt * dx;
    const cy = ay + tt * dy;
    if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) return true;
  }
  return false;
}
