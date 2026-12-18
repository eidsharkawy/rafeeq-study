"use client";

import React, { useMemo, useRef, useState } from "react";
import { Sparkles, Volume2 } from "lucide-react";
import { playFeedbackSound, speakWordAuto } from "@/lib/tts";
import { shuffleDeterministic } from "@/lib/game-characters";
import type { VocabWord } from "@/lib/types";
import { useApp } from "../AppProvider";
import { GameCompleteScreen } from "./GameCompleteScreen";
import { BattleProvider } from "../learn/BattleArena";
import { useBattleTheme } from "../learn/useBattleTheme";
import { useMemoryPreview } from "@/lib/memory-preview";

interface MemoryTile {
  uid: string;
  wordId: string;
  side: "en" | "ar";
  text: string;
  emoji: string;
  wordText: string;
}

/**
 * لعبة الذاكرة التفاعلية للكلمات الإنجليزية: اقلب البطاقات وطابق كل كلمة بمعناها مع صوت النطق.
 */
export function MemoryFlipGame({
  words,
  folderId,
  backHref,
}: {
  words: VocabWord[];
  folderId: string | null;
  backHref: string;
}) {
  const { settings, soundMuted, activeChild, refreshState } = useApp();
  const { theme } = useBattleTheme(activeChild?.id);
  const [seed, setSeed] = useState(1);

  const rounds = useMemo(() => {
    const picked = shuffleDeterministic(words, `mf:${seed}`).slice(0, 12);
    const out: VocabWord[][] = [];
    for (let i = 0; i < picked.length; i += 6) {
      out.push(picked.slice(i, i + 6));
    }
    return out.length > 0 ? out : [picked];
  }, [words, seed]);

  const [roundIdx, setRoundIdx] = useState(0);
  const currentWords = useMemo(() => rounds[roundIdx] || [], [rounds, roundIdx]);

  const tiles = useMemo<MemoryTile[]>(() => {
    const raw: MemoryTile[] = [];
    for (const w of currentWords) {
      raw.push({ uid: `en:${w.id}`, wordId: w.id, side: "en", text: w.word, emoji: w.emoji || "🔤", wordText: w.word });
      raw.push({ uid: `ar:${w.id}`, wordId: w.id, side: "ar", text: w.meaning_ar, emoji: "✨", wordText: w.word });
    }
    return shuffleDeterministic(raw, `mf-tiles:${seed}:${roundIdx}`);
  }, [currentWords, seed, roundIdx]);

  const [flipped, setFlipped] = useState<MemoryTile[]>([]);
  const [matchedIds, setMatchedIds] = useState<Set<string>>(new Set());
  const [mistakes, setMistakes] = useState(0);
  const [locked, setLocked] = useState(false);
  const [finished, setFinished] = useState(false);
  const [starsEarned, setStarsEarned] = useState(0);
  const [lastBattle, setLastBattle] = useState<{ key: string; correct: boolean } | null>(null);
  const seqRef = useRef(0);
  const totalWords = useMemo(() => rounds.reduce((s, r) => s + r.length, 0), [rounds]);
  const startedAtRef = useRef<number>(0);

  if (startedAtRef.current === 0 && typeof window !== "undefined") {
    startedAtRef.current = Date.now();
  }

  const { previewing, secondsLeft, skipPreview } = useMemoryPreview(`${seed}:${roundIdx}`);

  const tapTile = (tile: MemoryTile) => {
    if (previewing || locked || matchedIds.has(tile.wordId) || flipped.some((f) => f.uid === tile.uid)) return;
    if (tile.side === "en") {
      speakWordAuto(tile.wordText, { accent: settings.ttsAccent });
    } else {
      playFeedbackSound("tap", !soundMuted);
    }

    const nextFlipped = [...flipped, tile];
    setFlipped(nextFlipped);

    if (nextFlipped.length < 2) return;

    const [a, b] = nextFlipped;
    seqRef.current += 1;

    if (a.wordId === b.wordId && a.side !== b.side) {
      playFeedbackSound("correct", !soundMuted);
      setLastBattle({ key: `mf:${seed}:ok:${a.wordId}:${seqRef.current}`, correct: true });
      const nextMatched = new Set(matchedIds);
      nextMatched.add(a.wordId);
      setMatchedIds(nextMatched);
      setFlipped([]);

      fetch(`/api/words/${a.wordId}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answerId: a.wordId, mode: "memory-flip" }),
      }).catch(() => {});

      if (nextMatched.size >= currentWords.length) {
        setTimeout(async () => {
          if (roundIdx + 1 < rounds.length) {
            setRoundIdx((r) => r + 1);
            setMatchedIds(new Set());
            setFlipped([]);
          } else {
            setFinished(true);
            playFeedbackSound("complete", !soundMuted);
            // All pairs matched = correct; mistakes are extra attempts,
            // so they widen the total instead of zeroing the score.
            const score = totalWords;
            const res = await fetch("/api/practice", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                folder_id: folderId,
                mode: "memory-flip",
                score,
                total: totalWords + mistakes,
                set_key: rounds.flat().map((w) => w.id).join(","),
                duration_sec: Math.max(1, Math.round((Date.now() - (startedAtRef.current || Date.now())) / 1000)),
              }),
            }).catch(() => null);
            if (res?.ok) {
              const j = await res.json();
              setStarsEarned(Number(j.stars_earned || 5));
              refreshState();
            }
          }
        }, 480);
      }
    } else {
      setLocked(true);
      setMistakes((m) => m + 1);
      playFeedbackSound("wrong", !soundMuted);
      setLastBattle({ key: `mf:${seed}:bad:${seqRef.current}`, correct: false });
      setTimeout(() => {
        setFlipped([]);
        setLocked(false);
      }, 720);
    }
  };

  const restart = () => {
    setSeed((s) => s + 1);
    setRoundIdx(0);
    setFlipped([]);
    setMatchedIds(new Set());
    setMistakes(0);
    setLocked(false);
    setLastBattle(null);
    setFinished(false);
    startedAtRef.current = Date.now();
  };

  if (finished) {
    return (
      <GameCompleteScreen
        score={Math.max(0, totalWords - mistakes)}
        total={totalWords}
        starsEarned={starsEarned}
        backHref={backHref}
        onRetryAll={restart}
      />
    );
  }

  return (
    <div className="rafiq-qfit max-w-3xl mx-auto w-full">
      <div className="flex items-center justify-between text-xs sm:text-sm font-extrabold text-[#5C6370]">
        <span>المجموعة {roundIdx + 1} من {rounds.length} • {theme.heroEmoji}</span>
        <span>المتطابق: {matchedIds.size} / {currentWords.length}</span>
      </div>

      <BattleProvider
        key={seed}
        total={totalWords}
        setKey={`memory-flip:${folderId || "v"}:${seed}`}
        lastResult={lastBattle}
      />

      <div
        className="rounded-3xl border-2 border-[#E4D9C8] p-4 sm:p-5 space-y-3"
        style={{ background: `linear-gradient(180deg, ${theme.skyFrom} 0%, ${theme.skyTo} 100%)` }}
      >
        {previewing ? (
          <div className="flex flex-wrap items-center justify-center gap-2 text-center">
            <p className="text-sm sm:text-base font-extrabold text-[#1F242B]" role="status">
              👀 بص على الكروت واحفظ أماكنها… هتتقلب بعد {secondsLeft} ثواني
            </p>
            <button type="button" onClick={skipPreview} className="tactile-btn tactile-btn-primary min-h-[44px] px-4 py-2 rounded-2xl text-xs font-extrabold cursor-pointer">
              أنا جاهز، ابدأ ▶
            </button>
          </div>
        ) : (
          <p className="text-center text-xs sm:text-sm font-extrabold text-[#1F242B]">
            اقلب بطاقتين وطابق الكلمة بمعناها 🃏
          </p>
        )}

        <div className="rafiq-q-scroll grid grid-cols-3 sm:grid-cols-4 gap-2.5 sm:gap-3 content-start">
          {tiles.map((tile) => {
            const matched = matchedIds.has(tile.wordId);
            const open = previewing || matched || flipped.some((f) => f.uid === tile.uid);
            return (
              <button
                key={tile.uid}
                type="button"
                disabled={previewing || matched || locked}
                onClick={() => tapTile(tile)}
                className={`min-h-[86px] sm:min-h-[96px] rounded-2xl border-2 p-2.5 flex flex-col items-center justify-center gap-1 text-center transition-all cursor-pointer disabled:cursor-default ${
                  matched
                    ? "border-[#146B5E] bg-[#146B5E]/15 text-[#146B5E]"
                    : open
                      ? "border-[#2457A7] bg-[#FFFDF9] text-[#1F242B] shadow-md scale-[1.02]"
                      : "border-[#C44A20]/50 bg-[#FFFDF9] text-[#C44A20] hover:border-[#C44A20]"
                }`}
              >
                {open ? (
                  <>
                    <span className="text-xl leading-none">{tile.emoji}</span>
                    <span
                      dir={tile.side === "en" ? "ltr" : "rtl"}
                      className={`font-extrabold text-sm sm:text-base leading-snug ${
                        tile.side === "en" ? "font-english" : ""
                      }`}
                    >
                      {tile.text}
                    </span>
                    {tile.side === "en" && <Volume2 className="w-3.5 h-3.5 text-[#2457A7]" aria-hidden="true" />}
                  </>
                ) : (
                  <>
                    <Sparkles className="w-5 h-5" aria-hidden="true" />
                    <span className="text-xs font-extrabold">{theme.heroEmoji}</span>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
