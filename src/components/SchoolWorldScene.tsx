"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  DoorOpen,
  FileQuestion,
  Layers,
  LogOut,
  X,
} from "lucide-react";
import { useApp } from "./AppProvider";
import { RafiqAvatar } from "./learn/RafiqAvatar";
import { FolderIcon, SUBJECT_META } from "./SubjectBadge";
import type { FolderWithStats } from "@/lib/types";
import {
  DEFAULT_CHARACTER_POS,
  NORMAL_HOME_ROUTE,
  clampToCourtyard,
  computeDoorLayout,
  computeWalkPlan,
  getClassroomActions,
  getClassroomLessonLinks,
  MAX_WORLD_DOORS,
  selectWorldSubjects,
  stepPositionByKey,
  type FacingDir,
  type Point,
} from "@/lib/school-world";

function subscribeReducedMotion(onChange: () => void): () => void {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener?.("change", onChange);
  return () => mq.removeEventListener?.("change", onChange);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, getReducedMotionSnapshot, () => false);
}

function summarizeFolderCounts(folder: FolderWithStats): string {
  const parts: string[] = [];
  if (folder.questions_count > 0) parts.push(`${folder.questions_count} سؤال`);
  if (folder.words_count > 0) parts.push(`${folder.words_count} كلمة`);
  if (folder.cards_count > 0) parts.push(`${folder.cards_count} بطاقة`);
  return parts.slice(0, 2).join(" · ");
}

/**
 * School-world interactive courtyard + subject classrooms (`/school-world`).
 * Reuses the active student's real folders (`/api/folders?childId=...`) and
 * existing `RafiqAvatar` (theme + boy/girl + equipped store outfit/accessories).
 * Fixed px sizing on HUD/door controls keeps the fixed-viewport scene crisp
 * even when kidsMode enlarges the document root font-size.
 */
export function SchoolWorldScene() {
  const router = useRouter();
  const { activeChild, studentTheme, setGameMode } = useApp();
  const reducedMotion = usePrefersReducedMotion();

  const [folders, setFolders] = useState<FolderWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [exiting, setExiting] = useState(false);

  const [charPos, setCharPos] = useState<Point>(DEFAULT_CHARACTER_POS);
  const charPosRef = useRef<Point>(DEFAULT_CHARACTER_POS);
  const [facing, setFacing] = useState<FacingDir>("right");
  const [walkDurationMs, setWalkDurationMs] = useState(0);
  const [isWalking, setIsWalking] = useState(false);
  const [tapRipple, setTapRipple] = useState<{ id: number; x: number; y: number } | null>(null);
  const [openSubjectId, setOpenSubjectId] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const walkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rippleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    charPosRef.current = charPos;
  }, [charPos]);

  useEffect(() => {
    return () => {
      if (walkTimerRef.current) clearTimeout(walkTimerRef.current);
      if (rippleTimerRef.current) clearTimeout(rippleTimerRef.current);
    };
  }, []);

  const activeChildId = activeChild?.id;
  const [prevChildId, setPrevChildId] = useState(activeChildId);
  if (prevChildId !== activeChildId) {
    setPrevChildId(activeChildId);
    if (!activeChildId) {
      setFolders([]);
      setLoading(false);
    } else {
      setLoading(true);
    }
  }

  // Load the exact same folders source as HomePage.
  useEffect(() => {
    if (!activeChild?.id) {
      return;
    }
    let alive = true;
    const query = `?childId=${encodeURIComponent(activeChild.id)}`;
    fetch(`/api/folders${query}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { folders: [] }))
      .then((data) => {
        if (!alive) return;
        setFolders(Array.isArray(data.folders) ? (data.folders as FolderWithStats[]) : []);
      })
      .catch(() => {
        if (alive) setFolders([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [activeChild?.id]);

  const { activeGrade, subjects, totalSubjects } = useMemo(
    () => selectWorldSubjects(folders),
    [folders]
  );

  // Every subject gets a door: wings of MAX_WORLD_DOORS, paged in the HUD.
  const [wing, setWing] = useState(0);
  const wingCount = Math.max(1, Math.ceil(subjects.length / MAX_WORLD_DOORS));
  const safeWing = Math.min(wing, wingCount - 1);
  const wingSubjects = subjects.slice(
    safeWing * MAX_WORLD_DOORS,
    safeWing * MAX_WORLD_DOORS + MAX_WORLD_DOORS
  );

  const doorSlots = useMemo(() => computeDoorLayout(wingSubjects.length), [wingSubjects.length]);
  const isTwoRowFacade = wingSubjects.length > 4;

  const openSubject = useMemo(
    () => subjects.find((s) => s.id === openSubjectId) || null,
    [subjects, openSubjectId]
  );

  const classroomLessons = useMemo(
    () => (openSubject ? getClassroomLessonLinks(folders, openSubject) : []),
    [folders, openSubject]
  );

  const classroomActions = useMemo(
    () => (openSubject ? getClassroomActions(openSubject) : []),
    [openSubject]
  );

  // Sync native <dialog> modal open/close state cleanly.
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (openSubject) {
      if (!dlg.open) {
        try {
          dlg.showModal();
        } catch {
          dlg.setAttribute("open", "");
        }
      }
    } else if (dlg.open) {
      dlg.close();
    }
  }, [openSubject]);

  const cancelPendingWalk = useCallback(() => {
    if (walkTimerRef.current) {
      clearTimeout(walkTimerRef.current);
      walkTimerRef.current = null;
    }
    setIsWalking(false);
  }, []);

  const moveCharacterTo = useCallback(
    (target: Point, onArrive?: () => void) => {
      cancelPendingWalk();
      const plan = computeWalkPlan(charPosRef.current, target, {
        reducedMotion,
      });
      if (plan.facing) setFacing(plan.facing);
      setWalkDurationMs(plan.durationMs);
      setCharPos(plan.target);
      charPosRef.current = plan.target;

      if (plan.durationMs <= 0) {
        setIsWalking(false);
        onArrive?.();
        return;
      }

      setIsWalking(true);
      walkTimerRef.current = setTimeout(() => {
        walkTimerRef.current = null;
        setIsWalking(false);
        onArrive?.();
      }, plan.durationMs);
    },
    [cancelPendingWalk, reducedMotion]
  );

  const handleCourtyardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement | null;
    if (el?.closest("button, a")) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const rawX = ((e.clientX - rect.left) / rect.width) * 100;
    const rawY = ((e.clientY - rect.top) / rect.height) * 100;
    const clamped = clampToCourtyard({ x: rawX, y: rawY });

    if (!reducedMotion) {
      setTapRipple({ id: Date.now(), x: clamped.x, y: clamped.y });
      if (rippleTimerRef.current) clearTimeout(rippleTimerRef.current);
      rippleTimerRef.current = setTimeout(() => setTapRipple(null), 580);
    }

    moveCharacterTo(clamped);
  };

  const handleDoorActivate = (
    subject: FolderWithStats,
    slotIndex: number,
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    e.stopPropagation();
    const slot = doorSlots[slotIndex];
    const target = slot ? slot.standPoint : DEFAULT_CHARACTER_POS;
    const isKeyboard = e.detail === 0;
    if (isKeyboard || reducedMotion) {
      cancelPendingWalk();
      const clamped = clampToCourtyard(target);
      if (clamped.x < charPosRef.current.x - 0.5) setFacing("left");
      else if (clamped.x > charPosRef.current.x + 0.5) setFacing("right");
      setWalkDurationMs(0);
      setCharPos(clamped);
      charPosRef.current = clamped;
      setOpenSubjectId(subject.id);
      return;
    }

    moveCharacterTo(target, () => {
      setOpenSubjectId(subject.id);
    });
  };

  const handleStageKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (openSubjectId) return;
    const step = stepPositionByKey(charPosRef.current, e.key, 6);
    if (!step) return;
    e.preventDefault();
    cancelPendingWalk();
    if (step.facing) setFacing(step.facing);
    const stepMs = reducedMotion ? 0 : 140;
    setWalkDurationMs(stepMs);
    setCharPos(step.pos);
    charPosRef.current = step.pos;
    if (stepMs > 0) {
      setIsWalking(true);
      walkTimerRef.current = setTimeout(() => {
        walkTimerRef.current = null;
        setIsWalking(false);
      }, stepMs + 20);
    }
  };

  const handleExitNormalMode = async () => {
    if (exiting) return;
    setExiting(true);
    setOpenSubjectId(null);
    await setGameMode(false);
    router.push(NORMAL_HOME_ROUTE);
  };

  const closeClassroom = () => {
    setOpenSubjectId(null);
  };

  const isOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dlg = dialogRef.current;
    if (!dlg) return false;
    const r = dlg.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  };

  if (!activeChild) {
    return (
      <section
        className="rafiq-world-fit rafiq-school-world flex-1 min-h-0 flex items-center justify-center"
        data-testid="school-world-no-child"
      >
        <div className="tactile-card rounded-3xl p-6 max-w-md w-full text-center space-y-4">
          <h1 className="text-[20px] font-extrabold text-[#1F242B]">عالم المدرسة</h1>
          <p className="text-[14px] font-bold text-[#5C6370]">
            اختار ملف الطالب الأول عشان ندخل مدرسته وفصوله.
          </p>
          <button
            type="button"
            onClick={() => void handleExitNormalMode()}
            data-testid="school-world-exit"
            className="tactile-btn tactile-btn-primary h-[44px] px-[18px] rounded-[16px] text-[14px] font-extrabold inline-flex items-center gap-[8px] cursor-pointer"
          >
            <LogOut className="w-[16px] h-[16px] rtl:rotate-180" aria-hidden="true" />
            <span>الوضع العادي</span>
          </button>
        </div>
      </section>
    );
  }

  const topRowSubjects = isTwoRowFacade
    ? wingSubjects.slice(0, Math.ceil(wingSubjects.length / 2))
    : wingSubjects;
  const bottomRowSubjects = isTwoRowFacade
    ? wingSubjects.slice(Math.ceil(wingSubjects.length / 2))
    : [];

  const renderDoor = (subject: FolderWithStats, idx: number) => {
    const meta = SUBJECT_META[subject.subject_type] || SUBJECT_META.other;
    const countsText = summarizeFolderCounts(subject);
    return (
      <button
        key={subject.id}
        type="button"
        onClick={(e) => handleDoorActivate(subject, idx, e)}
        data-testid={`school-door-${subject.id}`}
        data-subject-door="true"
        aria-label={`دخول فصل ${subject.name}`}
        className={`group relative flex flex-col items-stretch justify-between rounded-t-[14px] rounded-b-[6px] border-2 overflow-hidden cursor-pointer transition-transform hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-1 min-h-[48px] min-w-[44px] flex-1 w-full ${
          isTwoRowFacade
            ? "max-w-[144px] sm:max-w-[180px] lg:max-w-[260px] h-full"
            : "max-w-[168px] sm:max-w-[210px] lg:max-w-[268px] h-full max-h-[184px]"
        }`}
        style={{
          backgroundColor: "var(--sw-door-card-bg)",
          borderColor: "var(--sw-door-card-border)",
          boxShadow: "0 3px 0 0 rgba(15, 23, 42, 0.22)",
        }}
      >
        {/* Striped classroom awning */}
        <span
          aria-hidden="true"
          className="rafiq-world-door-awning block w-full shrink-0 border-b border-black/15"
          style={{
            height: isTwoRowFacade ? "8px" : "12px",
            backgroundColor: meta.color,
            backgroundImage:
              "repeating-linear-gradient(90deg, rgba(255,255,255,0.3) 0 7px, transparent 7px 14px)",
          }}
        />

        {/* Upper door glass transom window + subject icon + brass doorknob */}
        <span
          aria-hidden="true"
          className="relative flex-1 min-h-0 flex items-center justify-center px-[4px] py-[2px]"
          style={{
            backgroundColor: `${meta.color}18`,
          }}
        >
          <span
            className={`rafiq-world-door-icon rounded-[8px] border flex items-center justify-center shadow-xs transition-transform group-hover:scale-105 ${
              isTwoRowFacade
                ? "w-[26px] h-[26px] sm:w-[34px] sm:h-[34px] lg:w-[40px] lg:h-[40px]"
                : "w-[34px] h-[34px] sm:w-[44px] sm:h-[44px] lg:w-[50px] lg:h-[50px]"
            }`}
            style={{
              backgroundColor: "var(--sw-door-card-bg)",
              borderColor: meta.color,
              color: meta.color,
            }}
          >
            <FolderIcon
              icon={subject.icon}
              subjectType={subject.subject_type}
              className={
                isTwoRowFacade
                  ? "w-[14px] h-[14px] sm:w-[18px] sm:h-[18px] lg:w-[21px] lg:h-[21px]"
                  : "w-[18px] h-[18px] sm:w-[22px] sm:h-[22px] lg:w-[26px] lg:h-[26px]"
              }
            />
          </span>
          {/* Brass doorknob */}
          <span
            className="absolute left-[5px] sm:left-[8px] lg:left-[12px] top-1/2 -translate-y-1/2 w-[5px] h-[5px] sm:w-[7px] sm:h-[7px] rounded-full border border-black/25"
            style={{ backgroundColor: "#E6A817" }}
          />
        </span>

        {/* Subject Nameplate Plaque */}
        <span
          className="rafiq-world-door-plaque block w-full px-[4px] py-[3px] sm:py-[5px] text-center border-t shrink-0"
          style={{
            backgroundColor: "var(--sw-door-card-bg)",
            borderColor: `${meta.color}45`,
            color: "var(--sw-door-card-ink)",
          }}
        >
          <span className="rafiq-world-door-name block font-extrabold leading-[1.15] text-[10.5px] min-[380px]:text-[11.5px] sm:text-[13px] lg:text-[14px] line-clamp-2 break-words">
            {subject.name}
          </span>
          {countsText && (
            <span className="hidden sm:block text-[10.5px] leading-[1.2] font-bold opacity-75 truncate mt-[2px]">
              {countsText}
            </span>
          )}
        </span>
      </button>
    );
  };

  return (
    <div
      className="rafiq-world-fit rafiq-school-world flex-1 min-h-0 flex flex-col gap-[8px] w-full overflow-hidden"
      data-testid="school-world-root"
      data-student-theme-active={studentTheme}
    >
      {/* Top HUD Bar: fixed-px sizing so kidsMode doesn't bloat vertical space */}
      <div className="shrink-0 flex items-center justify-between gap-[8px] h-[44px]">
        <div className="flex items-center gap-[8px] min-w-0">
          <h1 className="text-[16px] sm:text-[19px] font-extrabold text-[#1F242B] truncate leading-none">
            مدرسة {activeChild.name}
          </h1>
          {activeGrade && (
            <span className="hidden sm:inline-flex items-center px-[10px] py-[4px] rounded-full bg-[#F2EADB] border border-[#E4D9C8] text-[12px] font-bold text-[#5C6370] shrink-0">
              {activeGrade.name}
            </span>
          )}
          {wingCount > 1 && (
            <span className="inline-flex items-center gap-[4px] shrink-0" data-testid="school-world-wings">
              <button
                type="button"
                disabled={safeWing === 0}
                onClick={() => setWing(Math.max(0, safeWing - 1))}
                aria-label="الجناح اللي قبله"
                className="inline-flex items-center justify-center w-[36px] h-[36px] rounded-[12px] bg-[#F2EADB] border border-[#E4D9C8] text-[14px] font-extrabold text-[#2457A7] disabled:opacity-40 cursor-pointer"
              >
                ›
              </button>
              <span className="px-[8px] h-[36px] inline-flex items-center rounded-[12px] bg-[#F2EADB] border border-[#E4D9C8] text-[12px] font-extrabold text-[#5C6370]">
                جناح {safeWing + 1}/{wingCount} · {totalSubjects} مادة
              </span>
              <button
                type="button"
                disabled={safeWing >= wingCount - 1}
                onClick={() => setWing(Math.min(wingCount - 1, safeWing + 1))}
                aria-label="الجناح اللي بعده"
                data-testid="school-world-next-wing"
                className="inline-flex items-center justify-center w-[36px] h-[36px] rounded-[12px] bg-[#F2EADB] border border-[#E4D9C8] text-[14px] font-extrabold text-[#2457A7] disabled:opacity-40 cursor-pointer"
              >
                ‹
              </button>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleExitNormalMode()}
          disabled={exiting}
          data-testid="school-world-exit"
          aria-label="العودة للوضع العادي"
          className="tactile-btn tactile-btn-soft h-[44px] px-[12px] sm:px-[16px] rounded-[14px] text-[13px] sm:text-[14px] font-extrabold inline-flex items-center gap-[6px] shrink-0 cursor-pointer"
        >
          <LogOut className="w-[16px] h-[16px] shrink-0 text-[#C44A20] rtl:rotate-180" aria-hidden="true" />
          <span>الوضع العادي</span>
        </button>
      </div>

      {/* Main School Courtyard Stage */}
      {loading ? (
        <div
          className="flex-1 min-h-0 rounded-[24px] border-2 animate-pulse"
          style={{
            backgroundColor: "var(--bg-recessed)",
            borderColor: "var(--border-warm)",
          }}
          aria-label="جاري تحميل عالم المدرسة"
        />
      ) : subjects.length === 0 ? (
        <div
          className="flex-1 min-h-0 rounded-[24px] border-2 flex flex-col items-center justify-center p-[20px] text-center gap-[14px]"
          style={{
            background: "linear-gradient(180deg, var(--sw-sky-top), var(--sw-courtyard-top))",
            borderColor: "var(--sw-stage-border)",
          }}
          data-testid="school-world-empty"
        >
          <RafiqAvatar mood="thinking" idle={false} className="w-20 sm:w-24" />
          <div className="tactile-card rounded-[24px] p-[18px] max-w-sm space-y-2">
            <h2 className="text-[18px] font-extrabold text-[#1F242B]">لسه مفيش فصول في مدرستك</h2>
            <p className="text-[13px] font-bold text-[#5C6370]">
              أول ما تتضاف موادك الدراسية هتظهر هنا كل مادة بفصلها وبابها الخاص.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void handleExitNormalMode()}
                className="tactile-btn tactile-btn-primary h-[44px] px-[18px] rounded-[14px] text-[14px] font-extrabold inline-flex items-center gap-[8px] cursor-pointer"
              >
                <span>الوضع العادي</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          ref={stageRef}
          role="region"
          aria-label="ساحة عالم المدرسة — اضغط في الساحة للمشي أو اختر باب فصل"
          tabIndex={0}
          onClick={handleCourtyardClick}
          onKeyDown={handleStageKeyDown}
          data-testid="school-world-stage"
          className="flex-1 min-h-0 relative w-full rounded-[24px] border-2 overflow-hidden select-none focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)]"
          style={{
            borderColor: "var(--sw-stage-border)",
            background:
              "linear-gradient(180deg, var(--sw-sky-top) 0%, var(--sw-sky-bottom) 34%, var(--sw-courtyard-top) 56%, var(--sw-courtyard-bottom) 100%)",
          }}
        >
          {/* Layer 1A: Full-bleed stretchable landscape bands (sky stars, courtyard, walkway) */}
          <svg
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 1000 620"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            {/* Twilight stars (visible in dark mode only) */}
            <g opacity="var(--sw-star-opacity)">
              <circle cx="110" cy="28" r="2.2" fill="#FFFFFF" />
              <circle cx="195" cy="48" r="1.8" fill="#FDE68A" />
              <circle cx="310" cy="24" r="2" fill="#FFFFFF" />
              <circle cx="690" cy="30" r="2.2" fill="#FFFFFF" />
              <circle cx="800" cy="20" r="1.8" fill="#FDE68A" />
              <circle cx="905" cy="46" r="2.2" fill="#FFFFFF" />
            </g>

            {/* Courtyard Ground Band */}
            <rect
              x="0"
              y={isTwoRowFacade ? "372" : "348"}
              width="1000"
              height="278"
              fill="var(--sw-courtyard-top)"
            />
            <rect
              x="0"
              y="476"
              width="1000"
              height="154"
              fill="var(--sw-courtyard-bottom)"
              opacity="0.55"
            />

            {/* Side Garden Turf Strips */}
            <path
              d={`M0,${isTwoRowFacade ? 382 : 360} Q88,${isTwoRowFacade ? 388 : 366} 116,620 L0,620 Z`}
              fill="var(--sw-grass)"
            />
            <path
              d={`M1000,${isTwoRowFacade ? 382 : 360} Q912,${isTwoRowFacade ? 388 : 366} 884,620 L1000,620 Z`}
              fill="var(--sw-grass)"
            />

            {/* Central Courtyard Stone Footpath */}
            <path
              d={`M390,${isTwoRowFacade ? 378 : 356} L610,${isTwoRowFacade ? 378 : 356} L690,620 L310,620 Z`}
              fill="var(--sw-path)"
              stroke="var(--sw-path-border)"
              strokeWidth="3"
            />
            <line x1="368" y1="448" x2="632" y2="448" stroke="var(--sw-path-border)" strokeWidth="2" opacity="0.65" />
            <line x1="346" y1="518" x2="654" y2="518" stroke="var(--sw-path-border)" strokeWidth="2" opacity="0.65" />
            <line x1="326" y1="582" x2="674" y2="582" stroke="var(--sw-path-border)" strokeWidth="2" opacity="0.65" />
          </svg>

          {/* Layer 1B: Aspect-preserving sky & architectural details (fully inside scene, zero clipping) */}
          {/* Sun / Moon — seated cleanly in upper-left open sky clear of roof & stage border */}
          <svg
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 80 80"
            className="pointer-events-none absolute top-[1.6%] left-[2.6%] sm:top-[1.8%] sm:left-[3.8%] w-[28px] h-[28px] min-[380px]:w-[32px] min-[380px]:h-[32px] sm:w-[40px] sm:h-[40px] lg:w-[42px] lg:h-[42px]"
          >
            <circle cx="40" cy="40" r="34" fill="var(--sw-sun)" opacity="0.22" />
            <circle cx="40" cy="40" r="22" fill="var(--sw-sun)" opacity="0.96" />
          </svg>

          {/* Cloud — cleanly inside upper-right open sky */}
          <svg
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 120 44"
            className="pointer-events-none absolute top-[1.8%] right-[5%] sm:top-[2%] sm:right-[6%] w-[56px] sm:w-[82px] h-auto"
          >
            <ellipse cx="58" cy="26" rx="44" ry="13" fill="var(--sw-cloud)" />
            <ellipse cx="42" cy="18" rx="24" ry="12" fill="var(--sw-cloud)" />
            <ellipse cx="76" cy="20" rx="22" ry="11" fill="var(--sw-cloud)" />
          </svg>

          {/* School Roof Trapezoid — symmetrically aligned to the facade overhang, strictly inside scene */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-[1.4%] sm:inset-x-[3.5%] lg:inset-x-[4.5%] ${
              isTwoRowFacade
                ? "top-[8.4%] h-[8.4%] sm:top-[9.6%] sm:h-[8.2%]"
                : "top-[12.2%] h-[9.4%] sm:top-[12.6%] sm:h-[9.2%]"
            }`}
          >
            <svg
              viewBox="0 0 1000 84"
              preserveAspectRatio="none"
              className="w-full h-full"
            >
              <polygon
                points="6,74 994,74 950,6 50,6"
                fill="var(--sw-roof)"
                stroke="var(--sw-roof-dark)"
                strokeWidth="3.5"
                vectorEffect="non-scaling-stroke"
              />
              <rect x="0" y="70" width="1000" height="14" rx="4" fill="var(--sw-roof-dark)" />
            </svg>
          </div>

          {/* Central Clock Tower Pediment + Flagpole (true circle, crisp margin from top border) */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute left-1/2 -translate-x-1/2 flex items-end justify-center ${
              isTwoRowFacade
                ? "top-[1.4%] h-[15.4%] sm:top-[1.6%] sm:h-[16.2%]"
                : "top-[2.2%] h-[19.4%] sm:top-[2.4%] sm:h-[19.4%]"
            }`}
            style={{ aspectRatio: "140 / 98" }}
          >
            <svg viewBox="0 0 140 98" className="w-full h-full">
              {/* Flagpole + pennant */}
              <line x1="70" y1="24" x2="70" y2="5" stroke="var(--sw-roof-dark)" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M70,6 L104,13.5 L70,21 Z" fill="var(--sw-roof-trim)" />
              {/* Pediment triangle */}
              <polygon
                points="12,96 70,24 128,96"
                fill="var(--sw-wall)"
                stroke="var(--sw-roof-dark)"
                strokeWidth="4.5"
                strokeLinejoin="round"
              />
              {/* True circular school clock */}
              <circle cx="70" cy="68" r="20" fill="var(--sw-door-card-bg)" stroke="var(--sw-roof-dark)" strokeWidth="3.5" />
              <circle cx="70" cy="68" r="2.2" fill="var(--sw-roof-dark)" />
              <line x1="70" y1="68" x2="70" y2="55" stroke="var(--sw-door-card-ink)" strokeWidth="3" strokeLinecap="round" />
              <line x1="70" y1="68" x2="80" y2="71" stroke="var(--sw-roof)" strokeWidth="2.6" strokeLinecap="round" />
            </svg>
          </div>

          {/* Left Stylized Schoolyard Tree (true circular canopy!) */}
          <svg
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 96 128"
            className="pointer-events-none absolute bottom-[6%] left-[1%] w-[48px] sm:w-[74px] md:w-[86px] h-auto"
          >
            <rect x="41" y="72" width="14" height="50" rx="4" fill="var(--sw-trunk)" />
            <circle cx="48" cy="54" r="30" fill="var(--sw-tree-dark)" />
            <circle cx="58" cy="40" r="24" fill="var(--sw-tree-light)" />
            <circle cx="32" cy="48" r="20" fill="var(--sw-tree-light)" />
          </svg>

          {/* Right Stylized Schoolyard Tree */}
          <svg
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 96 128"
            className="pointer-events-none absolute bottom-[6%] right-[1%] w-[48px] sm:w-[74px] md:w-[86px] h-auto"
          >
            <rect x="41" y="72" width="14" height="50" rx="4" fill="var(--sw-trunk)" />
            <circle cx="48" cy="54" r="30" fill="var(--sw-tree-dark)" />
            <circle cx="38" cy="40" r="24" fill="var(--sw-tree-light)" />
            <circle cx="64" cy="48" r="20" fill="var(--sw-tree-light)" />
          </svg>

          {/* Cozy Wooden Courtyard Bench (aspect-preserving) */}
          <svg
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 100 54"
            className="pointer-events-none absolute bottom-[12%] right-[11%] sm:right-[12%] w-[52px] sm:w-[78px] h-auto opacity-95"
          >
            <rect x="8" y="8" width="84" height="12" rx="4" fill="var(--sw-bench)" stroke="var(--sw-bench-dark)" strokeWidth="2.5" />
            <rect x="4" y="24" width="92" height="11" rx="4" fill="var(--sw-bench)" stroke="var(--sw-bench-dark)" strokeWidth="2.5" />
            <rect x="16" y="35" width="9" height="16" rx="2" fill="var(--sw-bench-dark)" />
            <rect x="75" y="35" width="9" height="16" rx="2" fill="var(--sw-bench-dark)" />
          </svg>

          {/* Layer 2: School Building Facade + Classroom Doors */}
          <div
            className={`absolute inset-x-[2%] sm:inset-x-[5%] lg:inset-x-[6%] flex flex-col justify-between rounded-b-[14px] border-2 px-[6px] sm:px-[18px] lg:px-[24px] py-[6px] sm:py-[10px] lg:py-[12px] ${
              isTwoRowFacade
                ? "top-[16.5%] h-[44.5%] sm:top-[17.5%] sm:h-[43.5%]"
                : "top-[21.4%] h-[35.5%] sm:top-[21.6%] sm:h-[35.5%]"
            }`}
            style={{
              backgroundColor: "var(--sw-wall)",
              borderColor: "var(--sw-wall-border)",
              boxShadow: "0 5px 0 0 rgba(15, 23, 42, 0.16)",
            }}
          >
            <div
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-[5px] sm:h-[7px] rounded-b-[10px]"
              style={{ backgroundColor: "var(--sw-wall-border)", opacity: 0.45 }}
            />

            {isTwoRowFacade ? (
              <div className="flex-1 min-h-0 flex flex-col gap-[6px] sm:gap-[10px]">
                <div className="flex-1 min-h-0 flex items-stretch justify-center gap-[6px] sm:gap-[14px] lg:gap-[20px]">
                  {topRowSubjects.map((subject, i) => renderDoor(subject, i))}
                </div>
                <div
                  aria-hidden="true"
                  className="h-[3px] w-full rounded-full shrink-0"
                  style={{ backgroundColor: "var(--sw-wall-border)", opacity: 0.65 }}
                />
                <div className="flex-1 min-h-0 flex items-stretch justify-center gap-[6px] sm:gap-[14px] lg:gap-[20px]">
                  {bottomRowSubjects.map((subject, i) =>
                    renderDoor(subject, topRowSubjects.length + i)
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex items-end justify-center gap-[8px] sm:gap-[16px] lg:gap-[22px] pt-[4px]">
                {topRowSubjects.map((subject, i) => renderDoor(subject, i))}
              </div>
            )}
          </div>

          {/* Layer 3: Tap Ripple Indicator on Courtyard Ground */}
          {tapRipple && !reducedMotion && (
            <span
              key={tapRipple.id}
              aria-hidden="true"
              className="rafiq-world-tap-ring pointer-events-none absolute w-[28px] h-[28px] rounded-full border-2"
              style={{
                left: `${tapRipple.x}%`,
                top: `${tapRipple.y}%`,
                borderColor: "var(--accent-terracotta)",
              }}
            />
          )}

          {/* Layer 4: Full-Body Walking Character (RafiqAvatar) — GPU compositor transform */}
          <div
            aria-hidden="true"
            data-testid="school-world-character"
            data-char-x={Math.round(charPos.x)}
            data-char-y={Math.round(charPos.y)}
            data-char-facing={facing}
            data-char-walking={isWalking ? "true" : "false"}
            className="pointer-events-none absolute inset-0"
            style={{
              transform: `translate3d(${charPos.x}%, ${charPos.y}%, 0)`,
              transition:
                walkDurationMs > 0
                  ? `transform ${walkDurationMs}ms linear`
                  : "none",
              willChange: "transform",
            }}
          >
            <div className="absolute top-0 left-0 -translate-x-1/2 -translate-y-full flex flex-col items-center">
              <div
                className={
                  isWalking ? "rafiq-world-char-walk" : "rafiq-world-char-idle"
                }
              >
                <div
                  style={{
                    transform: facing === "left" ? "scaleX(-1)" : "scaleX(1)",
                    transition: reducedMotion ? "none" : "transform 120ms ease-out",
                  }}
                >
                  <RafiqAvatar
                    mood="happy"
                    idle={false}
                    fullBody
                    className="rafiq-world-char-avatar w-[54px] sm:w-[64px] md:w-[68px]"
                  />
                </div>
              </div>
              <span className="-mt-[4px] block w-[36px] sm:w-[44px] h-[9px] rounded-full bg-black/25 dark:bg-black/45 blur-[1px]" />
            </div>
          </div>

          {/* Subtle Compact Helper Pill at bottom center (auto-hidden on short screens) */}
          <div
            aria-hidden="true"
            className="rafiq-world-hint pointer-events-none absolute bottom-[8px] inset-x-[8px] flex justify-center"
          >
            <span
              className="px-[12px] py-[4px] rounded-full text-[11.5px] sm:text-[12.5px] leading-[1.3] font-bold border shadow-xs whitespace-nowrap"
              style={{
                backgroundColor: "var(--sw-hud-bg)",
                borderColor: "var(--sw-stage-border)",
                color: "var(--ink-primary)",
              }}
            >
              اضغط في الساحة للمشي أو اختار باب الفصل
            </span>
          </div>
        </div>
      )}

      {/* Classroom Native Modal Dialog (overlay over courtyard) */}
      <dialog
        ref={dialogRef}
        aria-labelledby="classroom-dialog-title"
        data-testid="school-classroom-dialog"
        className="rafiq-classroom-dialog"
        onClose={() => setOpenSubjectId(null)}
        onPointerDown={(e) => {
          pressedOutsideRef.current = isOutsideDialog(e);
        }}
        onPointerUp={(e) => {
          if (pressedOutsideRef.current && isOutsideDialog(e)) {
            closeClassroom();
          }
          pressedOutsideRef.current = false;
        }}
      >
        {openSubject && (() => {
          const meta = SUBJECT_META[openSubject.subject_type] || SUBJECT_META.other;
          return (
            <div className="flex flex-col max-h-[min(82dvh,680px)] w-full">
              {/* Classroom Header */}
              <div
                className="shrink-0 flex items-center justify-between gap-[12px] px-[16px] sm:px-[20px] py-[14px] border-b"
                style={{
                  borderColor: "var(--border-warm)",
                  backgroundColor: `${meta.color}14`,
                }}
              >
                <div className="flex items-center gap-[12px] min-w-0">
                  <span
                    className="w-[44px] h-[44px] rounded-[14px] flex items-center justify-center shrink-0 text-white shadow-xs"
                    style={{ backgroundColor: meta.color }}
                  >
                    <FolderIcon
                      icon={openSubject.icon}
                      subjectType={openSubject.subject_type}
                      className="w-[22px] h-[22px]"
                    />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[12px] font-bold text-[#5C6370] leading-tight">
                      فصل {meta.label}
                    </div>
                    <h1
                      id="classroom-dialog-title"
                      className="text-[18px] sm:text-[20px] font-extrabold text-[#1F242B] truncate leading-snug"
                    >
                      {openSubject.name}
                    </h1>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeClassroom}
                  aria-label="إغلاق الفصل"
                  data-testid="classroom-close-btn"
                  className="tactile-btn tactile-btn-soft w-[44px] h-[44px] p-0 rounded-[14px] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-[20px] h-[20px]" aria-hidden="true" />
                </button>
              </div>

              {/* Direct Valid Subject Actions */}
              <div
                className="shrink-0 flex flex-wrap items-center gap-[8px] px-[16px] sm:px-[20px] py-[12px] border-b"
                style={{ borderColor: "var(--border-warm)" }}
              >
                {classroomActions.map((action) => {
                  const isQuiz = action.kind === "subject-quiz" || action.kind === "vocab-mcq";
                  const isCards = action.kind === "concept-cards" || action.kind === "flashcards";
                  return (
                    <Link
                      key={action.kind}
                      href={action.href}
                      data-testid={`classroom-action-${action.kind}`}
                      className={`tactile-btn h-[44px] px-[14px] rounded-[14px] text-[13px] font-extrabold inline-flex items-center gap-[6px] ${
                        isQuiz
                          ? "tactile-btn-primary"
                          : isCards
                            ? "tactile-btn-teal"
                            : "tactile-btn-soft"
                      }`}
                    >
                      {isQuiz ? (
                        <FileQuestion className="w-[16px] h-[16px] shrink-0" aria-hidden="true" />
                      ) : isCards ? (
                        <Layers className="w-[16px] h-[16px] shrink-0" aria-hidden="true" />
                      ) : (
                        <DoorOpen className="w-[16px] h-[16px] shrink-0" aria-hidden="true" />
                      )}
                      <span>{action.label}</span>
                    </Link>
                  );
                })}
              </div>

              {/* Scrollable Real Lessons List */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-[16px] sm:px-[20px] py-[12px] space-y-[8px]">
                <div className="text-[12.5px] font-extrabold text-[#5C6370] mb-[4px]">
                  دروس {openSubject.name} ({classroomLessons.length})
                </div>
                {classroomLessons.map((lesson) => (
                  <Link
                    key={lesson.id}
                    href={lesson.href}
                    data-testid={`classroom-lesson-${lesson.id}`}
                    className="tactile-card tactile-card-interactive rounded-[16px] px-[14px] py-[10px] min-h-[52px] flex items-center justify-between gap-[12px]"
                  >
                    <div className="flex items-center gap-[10px] min-w-0">
                      <span
                        className="w-[36px] h-[36px] rounded-[10px] flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: `${meta.color}18`,
                          color: meta.color,
                        }}
                      >
                        <BookOpen className="w-[16px] h-[16px]" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[14px] font-extrabold text-[#1F242B] truncate">
                          {lesson.name}
                        </div>
                        {(lesson.wordsCount > 0 ||
                          lesson.cardsCount > 0 ||
                          lesson.questionsCount > 0) && (
                          <div className="flex flex-wrap items-center gap-[8px] text-[12px] font-bold text-[#5C6370] mt-[2px]">
                            {lesson.wordsCount > 0 && <span>{lesson.wordsCount} كلمة</span>}
                            {lesson.cardsCount > 0 && <span>{lesson.cardsCount} بطاقة</span>}
                            {lesson.questionsCount > 0 && <span>{lesson.questionsCount} سؤال</span>}
                          </div>
                        )}
                      </div>
                    </div>
                    <ChevronLeft className="w-[16px] h-[16px] text-[#5C6370] shrink-0" aria-hidden="true" />
                  </Link>
                ))}
              </div>

              {/* Persistent Footer Bar: Return to Courtyard + Exit to Normal Mode */}
              <div
                className="shrink-0 flex flex-wrap items-center justify-between gap-[8px] px-[16px] sm:px-[20px] py-[12px] border-t"
                style={{
                  borderColor: "var(--border-warm)",
                  backgroundColor: "var(--bg-canvas)",
                }}
              >
                <button
                  type="button"
                  onClick={closeClassroom}
                  data-testid="classroom-back-courtyard"
                  className="tactile-btn tactile-btn-teal h-[44px] px-[16px] rounded-[14px] text-[13px] font-extrabold inline-flex items-center gap-[6px] cursor-pointer"
                >
                  <ArrowLeft className="w-[16px] h-[16px] shrink-0 rtl:rotate-180" aria-hidden="true" />
                  <span>ارجع للساحة</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExitNormalMode()}
                  disabled={exiting}
                  data-testid="classroom-exit-normal"
                  className="tactile-btn tactile-btn-soft h-[44px] px-[16px] rounded-[14px] text-[13px] font-extrabold inline-flex items-center gap-[6px] cursor-pointer"
                >
                  <LogOut className="w-[16px] h-[16px] shrink-0 text-[#C44A20] rtl:rotate-180" aria-hidden="true" />
                  <span>الوضع العادي</span>
                </button>
              </div>
            </div>
          );
        })()}
      </dialog>
    </div>
  );
}
