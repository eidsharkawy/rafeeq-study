"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, Volume2 } from "lucide-react";
import { playFeedbackSound, speakWordAuto } from "@/lib/tts";
import type { VocabWord } from "@/lib/types";
import { useApp } from "../AppProvider";
import { GameCompleteScreen } from "./GameCompleteScreen";
import { RafiqFace } from "../learn/RafiqFace";
import { BattleProvider } from "../learn/BattleArena";
import { shuffleDeterministic } from "@/lib/game-characters";

function chunkArray<T>(arr: T[], size: number): T[][] {
  const res: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    res.push(arr.slice(i, i + size));
  }
  return res;
}

export function MatchPairsGame({
  words,
  folderId,
  backHref,
}: {
  words: VocabWord[];
  folderId: string | null;
  backHref: string;
}) {
  const { settings, soundMuted, refreshState } = useApp();
  const [seed, setSeed] = useState(0);

  const rounds = useMemo(() => {
    const shuffled = shuffleDeterministic(words, `mp:${seed}:${words.map((w) => w.id).join(",")}`);
    return chunkArray(shuffled, 6);
  }, [words, seed]);

  const [roundIdx, setRoundIdx] = useState(0);
  const currentGroup = useMemo(() => rounds[roundIdx] || [], [rounds, roundIdx]);

  const groupKey = currentGroup.map((w) => w.id).join(",");
  const leftTiles = useMemo(
    () => shuffleDeterministic(currentGroup, `mp-l:${seed}:${roundIdx}:${groupKey}`),
    [currentGroup, seed, roundIdx, groupKey]
  );
  const rightTiles = useMemo(
    () => shuffleDeterministic(currentGroup, `mp-r:${seed}:${roundIdx}:${groupKey}`),
    [currentGroup, seed, roundIdx, groupKey]
  );

  const [selectedEnId, setSelectedEnId] = useState<string | null>(null);
  const [selectedArId, setSelectedArId] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<Set<string>>(new Set());
  const [mismatchIds, setMismatchIds] = useState<{ en?: string; ar?: string }>({});
  const [lastPair, setLastPair] = useState<"correct" | "wrong" | null>(null);
  const [lastBattle, setLastBattle] = useState<{ key: string; correct: boolean } | null>(null);
  const pairSeqRef = React.useRef(0);
  const [mistakes, setMistakes] = useState(0);
  const [finished, setFinished] = useState(false);
  const [starsEarned, setStarsEarned] = useState(0);
  const [startedAt] = useState(() => Date.now());

  const evaluatePair = (enId: string, arId: string) => {
    pairSeqRef.current += 1;
    if (enId === arId) {
      playFeedbackSound("correct", !soundMuted);
      setLastBattle({ key: `mp:${seed}:${enId}:${pairSeqRef.current}`, correct: true });
      const nextMatched = new Set(matchedIds);
      nextMatched.add(enId);
      setMatchedIds(nextMatched);
      setLastPair("correct");
      setSelectedEnId(null);
      setSelectedArId(null);

      fetch(`/api/words/${enId}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answerId: arId, mode: "match-pairs" }),
      }).catch(() => {});

      if (nextMatched.size === currentGroup.length) {
        setTimeout(async () => {
          if (roundIdx + 1 < rounds.length) {
            setRoundIdx((r) => r + 1);
            setMatchedIds(new Set());
            setLastPair(null);
          } else {
            setFinished(true);
            playFeedbackSound("complete", !soundMuted);
            const score = words.length;
            const res = await fetch("/api/practice", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                folder_id: folderId,
                mode: "match-pairs",
                score,
                total: words.length + mistakes,
                set_key: words.map((w) => w.id).join(","),
                duration_sec: Math.round((Date.now() - startedAt) / 1000),
              }),
            });
            if (res.ok) {
              const data = await res.json();
              setStarsEarned(Number(data.stars_earned || 5));
              refreshState();
            }
          }
        }, 420);
      }
    } else {
      playFeedbackSound("wrong", !soundMuted);
      setLastBattle({ key: `mp:${seed}:err:${pairSeqRef.current}`, correct: false });
      setMistakes((m) => m + 1);
      setMismatchIds({ en: enId, ar: arId });
      setLastPair("wrong");
      setTimeout(() => {
        setMismatchIds({});
        setLastPair(null);
        setSelectedEnId(null);
        setSelectedArId(null);
      }, 450);
    }
  };

  const handleEnTap = (word: VocabWord) => {
    if (matchedIds.has(word.id) || mismatchIds.en) return;
    speakWordAuto(word.word, { accent: settings.ttsAccent });
    if (selectedArId) {
      evaluatePair(word.id, selectedArId);
    } else {
      setSelectedEnId(word.id);
    }
  };

  const handleArTap = (word: VocabWord) => {
    if (matchedIds.has(word.id) || mismatchIds.ar) return;
    if (selectedEnId) {
      evaluatePair(selectedEnId, word.id);
    } else {
      setSelectedArId(word.id);
    }
  };

  const restart = () => {
    setSeed((s) => s + 1);
    setLastPair(null);
    setLastBattle(null);
    setRoundIdx(0);
    setSelectedEnId(null);
    setSelectedArId(null);
    setMatchedIds(new Set());
    setMismatchIds({});
    setMistakes(0);
    setFinished(false);
  };

  if (finished) {
    return (
      <GameCompleteScreen
        score={Math.max(0, words.length - mistakes)}
        total={words.length}
        starsEarned={starsEarned}
        backHref={backHref}
        onRetryAll={restart}
      />
    );
  }

  return (
    <div className="rafiq-qfit max-w-3xl mx-auto w-full">
      <div className="flex items-center justify-between text-xs sm:text-sm font-bold text-[#5C6370]">
        <span>المجموعة {roundIdx + 1} من {rounds.length}</span>
        <span>تم التوصيل: {matchedIds.size} / {currentGroup.length}</span>
      </div>

      <BattleProvider
        key={seed}
        total={words.length}
        setKey={`match-pairs:${folderId || "v"}:${seed}:${words.map((w) => w.id).join(",")}`}
        lastResult={lastBattle}
      />

      <div className="tactile-card rounded-2xl p-3.5 flex items-center gap-3 text-xs sm:text-sm font-semibold text-[#5C6370]">
        <RafiqFace mood={mismatchIds.en ? "sad" : lastPair === "correct" ? "happy" : lastPair === "wrong" ? "sad" : "thinking"} className="w-14 shrink-0 sm:w-16" />
        <span>اضغط على الكلمة الإنجليزية ثم اضغط على معناها العربي المقابل</span>
      </div>

      <div className="rafiq-q-scroll grid grid-cols-2 gap-3 sm:gap-5">
        {/* English Column */}
        <div className="space-y-2.5" dir="ltr">
          {leftTiles.map((item) => {
            const matched = matchedIds.has(item.id);
            const selected = selectedEnId === item.id;
            const mismatched = mismatchIds.en === item.id;

            return (
              <button
                key={item.id}
                type="button"
                disabled={matched}
                onClick={() => handleEnTap(item)}
                className={`w-full p-3.5 sm:p-4 rounded-2xl border-2 font-english font-bold text-base sm:text-lg flex items-center justify-between gap-2 transition-all cursor-pointer ${
                  matched
                    ? "bg-[#146B5E]/15 border-[#146B5E]/40 text-[#146B5E] opacity-60 cursor-default"
                    : mismatched
                      ? "bg-[#C93B3B]/15 border-[#C93B3B] text-[#C93B3B] animate-shake"
                      : selected
                        ? "bg-[#2457A7] border-[#2457A7] text-[#FFFDF9] shadow-md scale-[1.02]"
                        : "bg-[#FFFDF9] border-[#E4D9C8] text-[#1F242B] hover:border-[#2457A7]"
                }`}
              >
                <span className="truncate">{item.word}</span>
                {matched ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <Volume2 className={`w-4 h-4 shrink-0 ${selected ? "text-[#FFFDF9]" : "text-[#2457A7]"}`} />
                )}
              </button>
            );
          })}
        </div>

        {/* Arabic Column */}
        <div className="space-y-2.5">
          {rightTiles.map((item) => {
            const matched = matchedIds.has(item.id);
            const selected = selectedArId === item.id;
            const mismatched = mismatchIds.ar === item.id;

            return (
              <button
                key={item.id}
                type="button"
                disabled={matched}
                onClick={() => handleArTap(item)}
                className={`w-full p-3.5 sm:p-4 rounded-2xl border-2 font-bold text-base sm:text-lg flex items-center justify-between gap-2 transition-all cursor-pointer ${
                  matched
                    ? "bg-[#146B5E]/15 border-[#146B5E]/40 text-[#146B5E] opacity-60 cursor-default"
                    : mismatched
                      ? "bg-[#C93B3B]/15 border-[#C93B3B] text-[#C93B3B] animate-shake"
                      : selected
                        ? "bg-[#C44A20] border-[#C44A20] text-[#FFFDF9] shadow-md scale-[1.02]"
                        : "bg-[#FFFDF9] border-[#E4D9C8] text-[#1F242B] hover:border-[#C44A20]"
                }`}
              >
                <span className="truncate">{item.meaning_ar}</span>
                <span className="text-lg select-none">{item.emoji || "📝"}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
