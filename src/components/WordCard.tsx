"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, Star, Turtle, Volume2 } from "lucide-react";
import { speakEnglish } from "@/lib/tts";
import type { VocabWord } from "@/lib/types";
import { useApp } from "./AppProvider";
import { ReportButton } from "@/components/ReportButton";

export function WordCard({ word }: { word: VocabWord }) {
  const { settings } = useApp();
  const [speaking, setSpeaking] = useState(false);
  const [showExample, setShowExample] = useState(false);

  const handleSpeak = (slow = false) => {
    speakEnglish(word.word, {
      slow,
      accent: settings.ttsAccent,
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
    });
  };

  const handleSpeakExample = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!word.example_en) return;
    speakEnglish(word.example_en, {
      slow: false,
      accent: settings.ttsAccent,
    });
  };

  return (
    <div className="tactile-card rounded-2xl p-4 flex flex-col gap-3">
      {/* Top Row: Emoji + Word + Audio Buttons */}
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => handleSpeak(false)}
          className="flex-1 text-left group cursor-pointer"
          dir="ltr"
          title="اضغط لسماع النطق"
        >
          <div className="flex items-center gap-2.5">
            <span className="text-2xl sm:text-3xl select-none" aria-hidden="true">
              {word.emoji || "📝"}
            </span>
            <div>
              <div className="font-english font-extrabold text-xl sm:text-2xl text-[#1F242B] group-hover:text-[#2457A7] transition-colors">
                {word.word}
              </div>
              {word.syllables && (
                <div className="font-english text-xs font-semibold text-[#5C6370] mt-0.5">
                  {word.syllables}
                </div>
              )}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => handleSpeak(false)}
            aria-label={`نطق كلمة ${word.word}`}
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
              speaking
                ? "bg-[#2457A7] text-[#FFFDF9] speaking-pulse"
                : "bg-[#2457A7]/12 text-[#2457A7] hover:bg-[#2457A7] hover:text-[#FFFDF9]"
            }`}
          >
            <Volume2 className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => handleSpeak(true)}
            title="نطق بطيء للمساعدة"
            aria-label={`نطق بطيء لكلمة ${word.word}`}
            className="w-9 h-11 rounded-xl bg-[#F2EADB] text-[#5C6370] hover:text-[#1F242B] hover:bg-[#E8DEC9] flex items-center justify-center transition-colors cursor-pointer"
          >
            <Turtle className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Meaning + Arabic Phonetic Guide */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E4D9C8]/70">
        <div>
          <div className="text-base sm:text-lg font-bold text-[#1F242B]">{word.meaning_ar}</div>
          {word.phonetic_ar && (
            <div className="text-xs font-medium text-[#146B5E] mt-0.5">
              النطق: <span className="font-bold">{word.phonetic_ar}</span>
            </div>
          )}
        </div>

        {/* Mastery Stars (0..5) + Page Badge */}
        <div className="flex items-center gap-2">
          <ReportButton itemType="word" itemId={word.id} />
          {word.source_page != null && (
            <span className="px-2 py-0.5 rounded-full bg-[#2457A7]/10 text-[#2457A7] text-[11px] font-extrabold">
              ص {word.source_page}
            </span>
          )}
          <div className="flex items-center gap-0.5" title={`مستوى الإتقان: ${word.mastery_level} من 5`}>
          {[1, 2, 3, 4, 5].map((lvl) => (
            <Star
              key={lvl}
              className={`w-3.5 h-3.5 ${
                lvl <= word.mastery_level
                  ? "text-[#E6A817] fill-[#E6A817]"
                  : "text-[#D9CEBC]"
              }`}
            />
          ))}
          </div>
        </div>
      </div>

      {/* Expandable Example Sentence */}
      {word.example_en && (
        <div>
          <button
            type="button"
            onClick={() => setShowExample((v) => !v)}
            className="text-xs font-semibold text-[#5C6370] hover:text-[#1F242B] flex items-center gap-1 cursor-pointer min-h-[44px] px-2 -mx-2"
          >
            <span>مثال في جملة</span>
            {showExample ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showExample && (
            <div className="mt-2 p-3 rounded-xl bg-[#F2EADB]/70 border border-[#E4D9C8] space-y-1">
              <div className="flex items-center justify-between gap-2" dir="ltr">
                <p className="font-english text-sm font-semibold text-[#1F242B]">
                  {word.example_en}
                </p>
                <button
                  type="button"
                  onClick={handleSpeakExample}
                  className="w-11 h-11 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8] text-[#2457A7] flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label="نطق الجملة"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
              {word.example_ar && (
                <p className="text-xs text-[#5C6370]">{word.example_ar}</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
