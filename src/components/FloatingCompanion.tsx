"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { EyeOff, Maximize2, Minimize2, Sparkles, Store, X } from "lucide-react";
import { useApp } from "./AppProvider";
import "@/app/mobile-app.css";
import { RafiqAvatar } from "./learn/RafiqAvatar";
import { NewBadge } from "./NewBadge";
import {
  companionContextForRoute,
  pickCompanionMessage,
  shouldShowCompanion,
  type CompanionContext,
  type RafiqMood,
} from "@/lib/rafiq-companion-core";

/** RafiqFace fires this on every correct/wrong transition in a question. */
export const RAFIQ_MOOD_EVENT = "rafiq:mood";
/** Fired when a task/game is completed (GameCompleteScreen). */
export const RAFIQ_CELEBRATE_EVENT = "rafiq:celebrate";

const MESSAGE_MS = 4000;
// Fewer messages (UI review): mood reactions at most every 45s, route
// greetings only on home/exam screens and at most every 3 minutes,
// idle nudges rare. Rafiq encourages; he does not chatter.
const MOOD_THROTTLE_MS = 45_000;
const GREET_THROTTLE_MS = 3 * 60_000;
const IDLE_MS = 180_000;
const IDLE_COOLDOWN_MS = 10 * 60_000;

/**
 * Rafiq himself, floating in the corner of every kid screen (never on
 * login, parent admin, timed exams or print pages — see
 * shouldShowCompanion), wearing his equipped store accessories and
 * dropping short encouragement: on arrival, after a correct/wrong
 * answer (via RafiqFace mood events), on task completion, when idle,
 * and before exams. The bubble fades by itself; the child can shrink
 * him or hide him (saved per child on the server), and a tiny restore
 * button stays so hiding is never a dead end. He sits small above the
 * floating bottom dock, below headers/modals, shrinks hard on question
 * screens (mobile-app.css :has rule), and never blocks the page —
 * only Rafiq himself and his bubble/menu take pointer events.
 */
export function FloatingCompanion() {
  const pathname = usePathname();
  const { authLoaded, authenticated, studentAuthenticated, activeChild, companionMode, setCompanionMode } =
    useApp();
  const [mood, setMood] = useState<RafiqMood>("happy");
  const [message, setMessage] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const seedRef = useRef(0);
  const lastMoodAtRef = useRef(0);
  const lastIdleAtRef = useRef(0);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moodTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const visible =
    authLoaded &&
    (studentAuthenticated || authenticated) &&
    Boolean(activeChild) &&
    shouldShowCompanion(pathname);

  const say = useCallback((context: CompanionContext) => {
    seedRef.current += 1;
    setMessage(pickCompanionMessage(context, seedRef.current + Date.now() % 97));
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => setMessage(""), MESSAGE_MS);
  }, []);

  const react = useCallback(
    (nextMood: RafiqMood, context: CompanionContext) => {
      setMood(nextMood);
      say(context);
      if (moodTimerRef.current) clearTimeout(moodTimerRef.current);
      moodTimerRef.current = setTimeout(() => setMood("happy"), MESSAGE_MS);
    },
    [say]
  );

  // Greeting only where it helps (home / before exams), throttled —
  // navigating between features no longer triggers a bubble each time.
  const greetedRouteRef = useRef("");
  const lastGreetAtRef = useRef(0);
  useEffect(() => {
    if (!visible || !pathname || greetedRouteRef.current === pathname) return;
    greetedRouteRef.current = pathname;
    const context = companionContextForRoute(pathname);
    if (context !== "start" && context !== "beforeExam") return;
    if (Date.now() - lastGreetAtRef.current < GREET_THROTTLE_MS) return;
    lastGreetAtRef.current = Date.now();
    const t = setTimeout(() => say(context), 900);
    return () => clearTimeout(t);
  }, [visible, pathname, say]);

  // Correct / wrong answers anywhere a question shows RafiqFace.
  useEffect(() => {
    if (!visible) return;
    const onMood = (e: Event) => {
      const detail = (e as CustomEvent<{ mood?: string }>).detail;
      const now = Date.now();
      if (now - lastMoodAtRef.current < MOOD_THROTTLE_MS) return;
      lastMoodAtRef.current = now;
      if (detail?.mood === "happy") react("happy", "correct");
      else if (detail?.mood === "sad") react("sad", "wrong");
    };
    const onCelebrate = () => react("happy", "taskDone");
    window.addEventListener(RAFIQ_MOOD_EVENT, onMood);
    window.addEventListener(RAFIQ_CELEBRATE_EVENT, onCelebrate);
    return () => {
      window.removeEventListener(RAFIQ_MOOD_EVENT, onMood);
      window.removeEventListener(RAFIQ_CELEBRATE_EVENT, onCelebrate);
    };
  }, [visible, react]);

  // Gentle idle nudge, at most once every five minutes.
  useEffect(() => {
    if (!visible) return;
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const now = Date.now();
        if (now - lastIdleAtRef.current >= IDLE_COOLDOWN_MS && !document.hidden) {
          lastIdleAtRef.current = now;
          say("idle");
        }
        arm();
      }, IDLE_MS);
    };
    const reset = () => arm();
    arm();
    window.addEventListener("pointerdown", reset, { passive: true });
    window.addEventListener("keydown", reset);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", reset);
      window.removeEventListener("keydown", reset);
    };
  }, [visible, say]);

  useEffect(
    () => () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (moodTimerRef.current) clearTimeout(moodTimerRef.current);
    },
    []
  );

  if (!visible) return null;

  // Hidden: only a small, quiet restore button remains.
  if (companionMode === "hidden") {
    return (
      <button
        type="button"
        onClick={() => setCompanionMode("full")}
        title="إظهار رفيق"
        aria-label="إظهار رفيق"
        data-testid="rafiq-companion-restore"
        className="rafiq-floating-companion no-print fixed end-3 bottom-[calc(92px+env(safe-area-inset-bottom,0px))] xl:bottom-5 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-[#E4D9C8] bg-[#FFFDF9]/90 text-[#C44A20] shadow-md opacity-70 transition-opacity hover:opacity-100 cursor-pointer"
      >
        <Sparkles className="h-5 w-5" />
      </button>
    );
  }

  const mini = companionMode === "mini";
  return (
    <div
      data-testid="rafiq-companion"
      className="rafiq-floating-companion no-print pointer-events-none fixed end-3 sm:end-4 bottom-[calc(90px+env(safe-area-inset-bottom,0px))] xl:bottom-5 z-30 flex flex-col items-end gap-1 max-w-[calc(100vw-24px)]"
    >
      {message && (
        <div
          role="status"
          data-testid="rafiq-companion-bubble"
          className="pointer-events-auto relative flex items-start gap-2 max-w-[min(200px,calc(100vw-24px))] sm:max-w-[228px] rounded-2xl rounded-ee-md border border-[#E4D9C8] bg-[#FFFDF9] ps-3 pe-2 py-2 text-[12px] sm:text-[13px] font-extrabold leading-snug text-[#1F242B] shadow-lg"
        >
          <span className="min-w-0 flex-1 break-words pt-0.5">{message}</span>
          <button
            type="button"
            aria-label="إخفاء الرسالة"
            onClick={() => setMessage("")}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F2EADB] text-[#5C6370] hover:text-[#1F242B] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {menuOpen && (
        <div className="pointer-events-auto flex flex-col gap-1 rounded-2xl border border-[#E4D9C8] bg-[#FFFDF9] p-1.5 shadow-lg">
          <button
            type="button"
            onClick={() => {
              setCompanionMode(mini ? "full" : "mini");
              setMenuOpen(false);
            }}
            className="flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-[13px] font-extrabold text-[#1F242B] hover:bg-[#FAF6EE] cursor-pointer"
          >
            {mini ? <Maximize2 className="h-4 w-4" /> : <Minimize2 className="h-4 w-4" />}
            {mini ? "كبّر رفيق" : "صغّر رفيق"}
          </button>
          <Link
            href="/store"
            onClick={() => setMenuOpen(false)}
            className="flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-[13px] font-extrabold text-[#1F242B] hover:bg-[#FAF6EE]"
          >
            <Store className="h-4 w-4" />
            لبّس رفيق من المتجر <NewBadge featureId="store" />
          </Link>
          <button
            type="button"
            onClick={() => {
              setCompanionMode("hidden");
              setMenuOpen(false);
              setMessage("");
            }}
            className="flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-[13px] font-extrabold text-[#5C6370] hover:bg-[#FAF6EE] cursor-pointer"
          >
            <EyeOff className="h-4 w-4" />
            اخفي رفيق مؤقتاً
          </button>
        </div>
      )}

      <button
        type="button"
        aria-label="رفيق — دوس للتشجيع والخيارات"
        title="رفيق معاك دايماً 💙"
        onClick={() => {
          if (menuOpen) {
            setMenuOpen(false);
          } else {
            say("tap");
            setMenuOpen(true);
          }
        }}
        className="pointer-events-auto cursor-pointer rounded-full min-h-[44px] min-w-[44px] flex items-end justify-center transition-transform hover:scale-105 active:scale-95"
      >
        <RafiqAvatar
          mood={mood}
          bob={!mini && !message}
          pose={message && !mini ? "encourage" : undefined}
          className={mini ? "w-8 sm:w-9 xl:w-11" : "w-10 sm:w-12 xl:w-16"}
        />
      </button>
    </div>
  );
}
