"use client";
import React, { useEffect, useState } from "react";
import { MoonStar, Volume2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { WowHeader, useRafiqVoice, wowGet, wowPost } from "@/components/WowShared";

interface Story {
  title: string; paragraphs: string[]; spoken: string;
  words: Array<{ word: string; meaning_ar: string }>; fromWeakWords: boolean;
}

/** «قصص صوتية قبل النوم من كلماته»: a bedtime story in Rafiq's voice woven
 *  around the child's own hard words (reuses weak-words + existing TTS). */
function Inner() {
  const { activeChild } = useApp();
  const [story, setStory] = useState<Story | null>(null);
  const [done, setDone] = useState(false);
  const { speaking, activeParagraph, speak, stop } = useRafiqVoice();

  useEffect(() => { void wowGet("bedtime-story").then((j) => j && setStory(j)); }, [activeChild?.id]);

  async function listen() {
    if (!story) return;
    if (speaking) { stop(); return; }
    await speak(story.paragraphs.length ? story.paragraphs : story.spoken, "ar", "story");
    if (!done) {
      setDone(true);
      void wowPost({ action: "bedtime-story-done", words: story.words.length });
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <WowHeader Icon={MoonStar} cls="bg-[#3B3F8F]/12 text-[#3B3F8F]" featureId="bedtime-story"
        title="قصة قبل النوم من كلماتك"
        sub="رفيق يحكيلك قصة بصوته فيها كلماتك الصعبة، عشان تصحى بكره فاكرها" />
      {!story ? (
        <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />
      ) : (
        <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-4" data-testid="bedtime-story">
          <h2 className="font-extrabold text-xl sm:text-2xl text-center">{story.title}</h2>
          {story.words.length > 0 ? (
            <div className="flex flex-wrap justify-center gap-1.5">
              {story.words.map((w) => (
                <span key={w.word} dir="auto" className="px-3 py-1.5 rounded-full bg-[#3B3F8F]/10 text-[#3B3F8F] font-extrabold text-sm">
                  {w.word} = {w.meaning_ar}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-center font-bold text-[#5C6370]">مفيش كلمات صعبة دلوقتي، فالقصة دي للاستمتاع بس 🌙</p>
          )}
          <div className="space-y-3">
            {story.paragraphs.map((p, i) => (
              <p
                key={i}
                className={`font-bold leading-loose text-base sm:text-lg rounded-2xl px-2.5 py-1 transition-colors ${
                  speaking && activeParagraph === i ? "bg-[#3B3F8F]/12 text-[#1F242B]" : "text-[#1F242B]"
                }`}
              >
                {p}
              </p>
            ))}
          </div>
          <button type="button" onClick={() => void listen()} data-testid="bedtime-story-listen"
            className="tactile-btn w-full py-4 rounded-2xl font-extrabold text-lg inline-flex items-center justify-center gap-2 bg-[#3B3F8F] text-white min-h-[56px]">
            <Volume2 className="w-6 h-6" aria-hidden="true" />
            {speaking ? "وقف القصة" : done ? "اسمعها تاني بصوت رفيق" : "اسمع القصة بصوت رفيق"}
          </button>
          {done && <div className="text-center font-extrabold text-[#146B5E]">تصبح على خير يا بطل 🌙 +5 XP</div>}
        </section>
      )}
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
