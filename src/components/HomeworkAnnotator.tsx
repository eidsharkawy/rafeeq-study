"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Check,
  Download,
  Eraser,
  FileDown,
  Hand,
  Highlighter,
  Maximize2,
  Minimize2,
  Minus,
  PenLine,
  Plus,
  Redo2,
  RotateCcw,
  Type,
  Undo2,
  X,
} from "lucide-react";
import {
  drawAnnotationItems,
  HIGHLIGHT_COLOR,
  itemHit,
  PEN_COLORS,
  TEXT_FONT,
  type AnnItem,
  type HomeworkAnnotations,
  type StrokeItem,
  type TextItem,
} from "@/lib/annotations";

type Tool = "pen" | "hl" | "eraser" | "text" | "hand";
type Pages = Record<string, AnnItem[]>;

const PEN_W = 0.0042;
const HL_W = 0.028;
const ERASE_R = 0.018;
const TEXT_S = 0.034;
const MIN_ZOOM = 1;
const MAX_ZOOM = 5;

const COLOR_NAMES: Record<string, string> = {
  "#1F242B": "أسود",
  "#2457A7": "أزرق",
  "#C93B3B": "أحمر",
  "#146B5E": "أخضر",
};

interface TextDraft {
  x: number;
  y: number;
  value: string;
  color: string;
}

function ToolButton({
  label,
  active,
  onClick,
  disabled,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={onClick}
      disabled={disabled}
      className={`w-11 h-11 shrink-0 rounded-xl border-2 flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors ${
        active ? "bg-[#1F242B] text-[#FFFDF9] border-[#1F242B]" : "bg-[#FFFDF9] text-[#1F242B] border-[#E4D9C8] hover:border-[#C44A20]"
      }`}
    >
      {children}
    </button>
  );
}

export function HomeworkAnnotator({
  sessionId,
  pageIndexes,
  initial,
  onSavedChange,
}: {
  sessionId: string;
  /** indexes (in session.images) of the page photos */
  pageIndexes: number[];
  initial: HomeworkAnnotations;
  onSavedChange?: (hasWriting: boolean) => void;
}) {
  const [pageIdx, setPageIdx] = useState(pageIndexes[0] ?? 0);
  const [pages, setPages] = useState<Pages>(() => ({ ...(initial?.pages || {}) }));
  const [undo, setUndo] = useState<Record<string, AnnItem[][]>>({});
  const [redo, setRedo] = useState<Record<string, AnnItem[][]>>({});
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState<string>(PEN_COLORS[1]);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [aspect, setAspect] = useState(1.414);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [stageW, setStageW] = useState(0);
  const [full, setFull] = useState(false);
  const [draft, setDraft] = useState<TextDraft | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pagesRef = useRef(pages);
  const viewRef = useRef({ zoom, pan });
  useLayoutEffect(() => {
    pagesRef.current = pages;
    viewRef.current = { zoom, pan };
  }, [pages, zoom, pan]);
  const liveStroke = useRef<StrokeItem | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number; type: string }>());
  const gesture = useRef<{ startZoom: number; startPan: { x: number; y: number }; d0: number; m0: { x: number; y: number } } | null>(null);
  const [penSeen, setPenSeen] = useState(false);
  const erasing = useRef(false);
  const dirty = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const key = String(pageIdx);
  const items = pages[key] || [];

  // ---- layout: fit the page in the available box ----
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      setStageW(w);
      const maxH = full ? el.clientHeight : Math.max(320, window.innerHeight * 0.72);
      const baseW = Math.max(200, Math.min(w, maxH / aspect));
      setBox({ w: baseW, h: full ? el.clientHeight : baseW * aspect });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [aspect, full]);

  const baseW = box.w;
  const baseH = baseW * aspect;

  const clampPan = useCallback(
    (p: { x: number; y: number }, z: number) => {
      const cw = baseW * z;
      const ch = baseH * z;
      const sw = stageW || baseW;
      const sh = box.h;
      const fitX = (sw - cw) / 2;
      const fitY = (sh - ch) / 2;
      const x = cw <= sw ? fitX : Math.min(40, Math.max(sw - cw - 40, p.x));
      const y = ch <= sh ? Math.max(0, fitY) : Math.min(40, Math.max(sh - ch - 40, p.y));
      return { x, y };
    },
    [baseW, baseH, stageW, box.h]
  );

  useEffect(() => {
    setPan((p) => clampPan(p, viewRef.current.zoom));
  }, [clampPan]);

  // ---- drawing ----
  const redraw = useCallback(() => {
    const c = canvasRef.current;
    if (!c || !baseW) return;
    const res = (window.devicePixelRatio || 1) * Math.min(3, Math.max(1, viewRef.current.zoom));
    const W = Math.min(4096, Math.round(baseW * res));
    const H = Math.round(W * aspect);
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    const list = pagesRef.current[key] || [];
    const all = liveStroke.current ? [...list, liveStroke.current] : list;
    drawAnnotationItems(ctx as unknown as Parameters<typeof drawAnnotationItems>[0], all, W);
  }, [baseW, aspect, key]);

  const raf = useRef(0);
  const scheduleRedraw = useCallback(() => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(redraw);
  }, [redraw]);

  useEffect(() => {
    redraw();
  }, [redraw, pages, zoom]);

  // ---- persistence ----
  const flush = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    if (!dirty.current) return;
    dirty.current = false;
    setSaveState("saving");
    try {
      const res = await fetch(`/api/homework/${sessionId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "annotations", annotations: { v: 1, pages: pagesRef.current } }),
        keepalive: true,
      });
      setSaveState(res.ok ? "saved" : "error");
    } catch {
      dirty.current = true;
      setSaveState("error");
    }
  }, [sessionId]);

  useEffect(() => {
    onSavedChange?.(Object.values(pages).some((l) => l.length > 0));
  }, [pages, onSavedChange]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, [flush]);

  const commit = useCallback(
    (next: AnnItem[]) => {
      const k = String(pageIdx);
      const prev = pagesRef.current[k] || [];
      setUndo((u) => ({ ...u, [k]: [...(u[k] || []), prev].slice(-60) }));
      setRedo((r) => ({ ...r, [k]: [] }));
      const updated = { ...pagesRef.current, [k]: next };
      pagesRef.current = updated;
      setPages(updated);
      dirty.current = true;
      setSaveState("idle");
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(flush, 1200);
    },
    [pageIdx, flush]
  );

  const doUndo = () => {
    const stack = undo[key] || [];
    if (!stack.length) return;
    const prev = stack[stack.length - 1];
    setUndo((u) => ({ ...u, [key]: stack.slice(0, -1) }));
    setRedo((r) => ({ ...r, [key]: [...(r[key] || []), items] }));
    const updated = { ...pagesRef.current, [key]: prev };
    pagesRef.current = updated;
    setPages(updated);
    dirty.current = true;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flush, 1200);
  };

  const doRedo = () => {
    const stack = redo[key] || [];
    if (!stack.length) return;
    const next = stack[stack.length - 1];
    setRedo((r) => ({ ...r, [key]: stack.slice(0, -1) }));
    setUndo((u) => ({ ...u, [key]: [...(u[key] || []), items] }));
    const updated = { ...pagesRef.current, [key]: next };
    pagesRef.current = updated;
    setPages(updated);
    dirty.current = true;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flush, 1200);
  };

  // ---- coordinates ----
  const toPage = (clientX: number, clientY: number) => {
    const r = stageRef.current!.getBoundingClientRect();
    const { zoom: z, pan: p } = viewRef.current;
    const cx = (clientX - r.left - p.x) / z;
    const cy = (clientY - r.top - p.y) / z;
    return { x: cx / baseW, y: cy / baseW };
  };

  const measureText = useCallback((t: TextItem) => {
    const c = canvasRef.current?.getContext("2d");
    if (!c) return t.text.length * t.s * 0.55;
    c.save();
    c.font = `700 ${t.s * 1000}px ${TEXT_FONT}`;
    const w = Math.max(...t.text.split("\n").map((l) => c.measureText(l).width)) / 1000;
    c.restore();
    return w;
  }, []);

  const eraseAt = (x: number, y: number, first: boolean) => {
    const list = pagesRef.current[key] || [];
    const z = viewRef.current.zoom;
    const keep = list.filter((it) => !itemHit(it, x, y, ERASE_R / z, measureText));
    if (keep.length === list.length) return;
    if (first || !erasing.current) {
      commit(keep);
      erasing.current = true;
    } else {
      const updated = { ...pagesRef.current, [key]: keep };
      pagesRef.current = updated;
      setPages(updated);
      dirty.current = true;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(flush, 1200);
    }
  };

  const zoomAt = (newZoom: number, sx: number, sy: number) => {
    const { zoom: z, pan: p } = viewRef.current;
    const nz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, newZoom));
    const cx = (sx - p.x) / z;
    const cy = (sy - p.y) / z;
    const np = clampPan({ x: sx - cx * nz, y: sy - cy * nz }, nz);
    setZoom(nz);
    setPan(np);
  };

  const zoomBy = (f: number) => {
    const r = stageRef.current?.getBoundingClientRect();
    zoomAt(viewRef.current.zoom * f, (r?.width || 0) / 2, (r?.height || 0) / 2);
  };

  // ---- pointer handling ----
  const startGesture = () => {
    const pts = [...pointers.current.values()];
    const r = stageRef.current!.getBoundingClientRect();
    const m0 =
      pts.length >= 2
        ? { x: (pts[0].x + pts[1].x) / 2 - r.left, y: (pts[0].y + pts[1].y) / 2 - r.top }
        : { x: pts[0].x - r.left, y: pts[0].y - r.top };
    const d0 = pts.length >= 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    gesture.current = { startZoom: viewRef.current.zoom, startPan: viewRef.current.pan, d0, m0 };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (draft) {
      commitDraft();
      return;
    }
    stageRef.current?.setPointerCapture(e.pointerId);
    if (e.pointerType === "pen") setPenSeen(true);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    const touchCount = [...pointers.current.values()].filter((p) => p.type === "touch").length;

    if (touchCount >= 2) {
      // second finger: cancel the stroke in progress and pinch instead
      liveStroke.current = null;
      erasing.current = false;
      startGesture();
      scheduleRedraw();
      return;
    }
    const panOnly = tool === "hand" || (e.pointerType === "touch" && penSeen);
    if (panOnly) {
      startGesture();
      return;
    }
    const pt = toPage(e.clientX, e.clientY);
    if (tool === "pen" || tool === "hl") {
      liveStroke.current = {
        t: tool,
        c: tool === "hl" ? HIGHLIGHT_COLOR : color,
        w: (tool === "hl" ? HL_W : PEN_W) / Math.sqrt(viewRef.current.zoom),
        p: [pt.x, pt.y],
      };
      scheduleRedraw();
    } else if (tool === "eraser") {
      erasing.current = false;
      eraseAt(pt.x, pt.y, true);
    } else if (tool === "text") {
      // Keep the browser's mousedown focus change from stealing focus from the new text box.
      e.preventDefault();
      const list = pagesRef.current[key] || [];
      const hit = [...list].reverse().find((it) => it.t === "text" && itemHit(it, pt.x, pt.y, 0.005, measureText)) as
        | TextItem
        | undefined;
      if (hit) {
        commit(list.filter((it) => it !== hit));
        setDraft({ x: hit.x, y: hit.y, value: hit.text, color: hit.c });
      } else {
        setDraft({ x: pt.x, y: pt.y - TEXT_S * 0.6, value: "", color });
      }
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    const g = gesture.current;
    if (g) {
      const pts = [...pointers.current.values()];
      const r = stageRef.current!.getBoundingClientRect();
      if (pts.length >= 2 && g.d0 > 0) {
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const m = { x: (pts[0].x + pts[1].x) / 2 - r.left, y: (pts[0].y + pts[1].y) / 2 - r.top };
        const nz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, g.startZoom * (d / g.d0)));
        const cx = (g.m0.x - g.startPan.x) / g.startZoom;
        const cy = (g.m0.y - g.startPan.y) / g.startZoom;
        setZoom(nz);
        setPan(clampPan({ x: m.x - cx * nz, y: m.y - cy * nz }, nz));
      } else {
        const p = pts[0];
        setPan(clampPan({ x: g.startPan.x + (p.x - r.left - g.m0.x), y: g.startPan.y + (p.y - r.top - g.m0.y) }, viewRef.current.zoom));
      }
      return;
    }
    const pt = toPage(e.clientX, e.clientY);
    if (liveStroke.current) {
      const p = liveStroke.current.p;
      const lx = p[p.length - 2];
      const ly = p[p.length - 1];
      if (Math.hypot(pt.x - lx, pt.y - ly) < 0.0012 / viewRef.current.zoom) return;
      const events = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() || [];
      if (events.length > 1) {
        for (const ce of events) {
          const cp = toPage(ce.clientX, ce.clientY);
          p.push(cp.x, cp.y);
        }
      } else {
        p.push(pt.x, pt.y);
      }
      if (p.length > 3800) {
        commit([...(pagesRef.current[key] || []), liveStroke.current]);
        liveStroke.current = { ...liveStroke.current, p: [pt.x, pt.y] };
      }
      scheduleRedraw();
    } else if (tool === "eraser" && e.buttons) {
      eraseAt(pt.x, pt.y, false);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (gesture.current) {
      if (pointers.current.size === 0) gesture.current = null;
      else startGesture();
      return;
    }
    if (liveStroke.current) {
      const s = liveStroke.current;
      liveStroke.current = null;
      commit([...(pagesRef.current[key] || []), s]);
    }
    erasing.current = false;
  };

  const onWheel = (e: React.WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey && viewRef.current.zoom === 1) return;
    const r = stageRef.current!.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) {
      zoomAt(viewRef.current.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - r.left, e.clientY - r.top);
    } else {
      setPan((p) => clampPan({ x: p.x - e.deltaX, y: p.y - e.deltaY }, viewRef.current.zoom));
    }
  };

  // Ctrl/Cmd+wheel must not zoom the whole browser page.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const block = (ev: WheelEvent) => {
      if (ev.ctrlKey || ev.metaKey || viewRef.current.zoom > 1) ev.preventDefault();
    };
    el.addEventListener("wheel", block, { passive: false });
    return () => el.removeEventListener("wheel", block);
  }, []);

  const commitDraft = () => {
    if (!draft) return;
    const text = draft.value.trim();
    setDraft(null);
    if (!text) return;
    commit([...(pagesRef.current[key] || []), { t: "text", c: draft.color, s: TEXT_S, x: draft.x, y: draft.y, text }]);
  };

  const switchPage = (idx: number) => {
    commitDraft();
    setPageIdx(idx);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const exportFile = async (format: "png" | "pdf") => {
    commitDraft();
    await flush();
    const a = document.createElement("a");
    a.href = `/api/homework/${sessionId}/export?format=${format}${format === "png" ? `&i=${pageIdx}` : ""}`;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  useEffect(() => {
    if (!full) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [full]);

  const saveLabel =
    saveState === "saving" ? "بيحفظ..." : saveState === "saved" ? "اتحفظ ✓" : saveState === "error" ? "ما اتحفظش، هنحاول تاني" : "";

  return (
    <section
      className={
        full
          ? "fixed inset-0 z-[60] bg-[#FAF6EE] flex flex-col p-2 gap-2"
          : "tactile-card rounded-3xl p-3 sm:p-4 space-y-3"
      }
      aria-label="الكتابة على صفحة الواجب"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="font-extrabold text-[#1F242B] text-sm sm:text-base">اكتب على الصفحة ✍️</div>
        <div className="text-xs font-bold text-[#5C6370]" aria-live="polite">
          {saveLabel}
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 items-center" role="toolbar" aria-label="أدوات الكتابة">
        <ToolButton label="قلم" active={tool === "pen"} onClick={() => setTool("pen")}>
          <PenLine className="w-5 h-5" />
        </ToolButton>
        <ToolButton label="هايلايتر" active={tool === "hl"} onClick={() => setTool("hl")}>
          <Highlighter className="w-5 h-5" />
        </ToolButton>
        <ToolButton label="ممحاة" active={tool === "eraser"} onClick={() => setTool("eraser")}>
          <Eraser className="w-5 h-5" />
        </ToolButton>
        <ToolButton label="اكتب بالكيبورد" active={tool === "text"} onClick={() => setTool("text")}>
          <Type className="w-5 h-5" />
        </ToolButton>
        <ToolButton label="تحريك الصفحة" active={tool === "hand"} onClick={() => setTool("hand")}>
          <Hand className="w-5 h-5" />
        </ToolButton>
        <span className="w-px h-8 bg-[#E4D9C8] mx-0.5 shrink-0" />
        {PEN_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`لون ${COLOR_NAMES[c]}`}
            aria-pressed={color === c}
            onClick={() => {
              setColor(c);
              if (tool !== "text") setTool("pen");
            }}
            className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center cursor-pointer"
          >
            <span
              className={`w-7 h-7 rounded-full border-2 ${color === c ? "ring-2 ring-offset-2 ring-[#1F242B] border-[#FFFDF9]" : "border-[#FFFDF9]"}`}
              style={{ background: c }}
            />
          </button>
        ))}
        <span className="w-px h-8 bg-[#E4D9C8] mx-0.5 shrink-0" />
        <ToolButton label="تراجع" onClick={doUndo} disabled={!(undo[key] || []).length}>
          <Undo2 className="w-5 h-5" />
        </ToolButton>
        <ToolButton label="إعادة" onClick={doRedo} disabled={!(redo[key] || []).length}>
          <Redo2 className="w-5 h-5" />
        </ToolButton>
        <span className="w-px h-8 bg-[#E4D9C8] mx-0.5 shrink-0" />
        <ToolButton label="تكبير" onClick={() => zoomBy(1.4)} disabled={zoom >= MAX_ZOOM}>
          <Plus className="w-5 h-5" />
        </ToolButton>
        <ToolButton label="تصغير" onClick={() => zoomBy(1 / 1.4)} disabled={zoom <= MIN_ZOOM}>
          <Minus className="w-5 h-5" />
        </ToolButton>
        <ToolButton
          label="رجّع الحجم"
          onClick={() => {
            setZoom(1);
            setPan(clampPan({ x: 0, y: 0 }, 1));
          }}
          disabled={zoom === 1}
        >
          <RotateCcw className="w-5 h-5" />
        </ToolButton>
        <ToolButton label={full ? "خروج من ملء الشاشة" : "ملء الشاشة"} onClick={() => setFull((f) => !f)}>
          {full ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
        </ToolButton>
      </div>

      {pageIndexes.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto" role="tablist" aria-label="الصفحات">
          {pageIndexes.map((idx, n) => (
            <button
              key={idx}
              type="button"
              role="tab"
              aria-selected={idx === pageIdx}
              onClick={() => switchPage(idx)}
              className={`min-w-[44px] min-h-[44px] px-3 rounded-xl text-sm font-extrabold border-2 cursor-pointer ${
                idx === pageIdx ? "bg-[#C44A20] text-[#FFFDF9] border-[#C44A20]" : "bg-[#FFFDF9] border-[#E4D9C8] text-[#1F242B]"
              }`}
            >
              صفحة {n + 1}
            </button>
          ))}
        </div>
      )}

      {/* Stage */}
      <div ref={wrapRef} className={full ? "flex-1 min-h-0 relative" : "relative"} dir="ltr">
        <div
          ref={stageRef}
          className="relative overflow-hidden rounded-2xl bg-[#E9E1D2] select-none"
          style={{ height: box.h || 320, touchAction: "none", cursor: tool === "hand" ? "grab" : tool === "text" ? "text" : "crosshair" }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
        >
          <div
            className="absolute top-0 left-0 origin-top-left"
            style={{ width: baseW, height: baseH, transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          >
            <img
              src={`/api/homework/${sessionId}/image?i=${pageIdx}`}
              alt="صفحة الواجب"
              draggable={false}
              onLoad={(e) => {
                const im = e.currentTarget;
                if (im.naturalWidth) setAspect(im.naturalHeight / im.naturalWidth);
              }}
              className="absolute inset-0 w-full h-full pointer-events-none bg-white"
            />
            <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />
          </div>

          {draft && (
            <div
              className="absolute z-10 flex items-start gap-1"
              style={{
                left: Math.max(0, Math.min(pan.x + draft.x * baseW * zoom, baseW - 240)),
                top: pan.y + draft.y * baseW * zoom,
              }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <textarea
                autoFocus
                ref={(el) => {
                  if (el && document.activeElement !== el) requestAnimationFrame(() => el.focus());
                }}
                dir="auto"
                value={draft.value}
                onChange={(e) => setDraft({ ...draft, value: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    commitDraft();
                  } else if (e.key === "Escape") {
                    setDraft(null);
                  }
                }}
                rows={1}
                placeholder="اكتب..."
                className="min-w-[140px] max-w-[70vw] rounded-lg border-2 border-[#C44A20] bg-[#FFFDF9]/90 px-2 py-1 font-bold focus:outline-none"
                style={{ color: draft.color, fontSize: Math.max(14, TEXT_S * baseW * zoom), lineHeight: 1.3 }}
              />
              <button
                type="button"
                aria-label="تم"
                onClick={commitDraft}
                className="w-11 h-11 rounded-xl bg-[#146B5E] text-[#FFFDF9] flex items-center justify-center cursor-pointer"
              >
                <Check className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="إلغاء"
                onClick={() => setDraft(null)}
                className="w-11 h-11 rounded-xl bg-[#FFFDF9] border-2 border-[#E4D9C8] text-[#C93B3B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] sm:text-xs text-[#5C6370]">
          {penSeen ? "القلم بيكتب، والصباع بيحرّك الصفحة. " : ""}صباعين للتكبير والتحريك.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => exportFile("png")}
            className="tactile-btn tactile-btn-soft min-h-[44px] px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>صورة الصفحة</span>
          </button>
          <button
            type="button"
            onClick={() => exportFile("pdf")}
            className="tactile-btn tactile-btn-soft min-h-[44px] px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            <span>PDF</span>
          </button>
        </div>
      </div>
    </section>
  );
}
