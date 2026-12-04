"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Lightbulb,
  ListChecks,
  Loader2,
  PencilLine,
  RefreshCw,
  Ruler,
  Sparkles,
  X,
} from "lucide-react";
import { SUMMARY_KIND_LABELS, type LessonSummaryContent, type SummaryKind } from "@/lib/lesson-summary-core";

interface SummaryPayload {
  supported: boolean;
  summary: { content: LessonSummaryContent; updatedAt: string } | null;
  canGenerate: boolean;
  canRegenerate: boolean;
}

/** Text with `math` segments rendered as left-to-right chips so equations read correctly inside Arabic. */
function Rich({ text, className = "", plain = false }: { text: string; className?: string; plain?: boolean }) {
  const paragraphs = text.split(/\n{2,}|\n/).filter((p) => p.trim().length > 0);
  return (
    <>
      {paragraphs.map((p, i) => (
        <p key={i} className={className}>
          {p.split(/(`[^`]+`)/g).map((seg, j) =>
            seg.startsWith("`") && seg.endsWith("`") && seg.length > 2 ? (
              <bdi key={j} dir="ltr" className={plain ? "en-expr" : "math-expr"}>
                {seg.slice(1, -1)}
              </bdi>
            ) : (
              <React.Fragment key={j}>{seg.replace(/`/g, "")}</React.Fragment>
            )
          )}
        </p>
      ))}
    </>
  );
}

function SectionTitle({ icon, title, count }: { icon: React.ReactNode; title: string; count?: number }) {
  return (
    <h3 className="flex items-center gap-2 text-base sm:text-lg font-extrabold text-[#1F242B]">
      <span className="w-8 h-8 rounded-xl bg-[#C44A20]/10 text-[#C44A20] inline-flex items-center justify-center shrink-0">
        {icon}
      </span>
      <span>{title}</span>
      {count ? <span className="text-xs font-bold text-[#5C6370]">({count})</span> : null}
    </h3>
  );
}

function SelfCheck({ items, plain }: { items: LessonSummaryContent["check"]; plain: boolean }) {
  const [open, setOpen] = useState<Record<number, boolean>>({});
  return (
    <ol className="space-y-3" data-testid="summary-check">
      {items.map((q, i) => (
        <li key={i} className="rounded-2xl border-2 border-[#E4D9C8] bg-[#FFFDF9] p-4 space-y-2">
          <div className="flex gap-3">
            <span className="w-7 h-7 rounded-full bg-[#2457A7] text-white text-sm font-extrabold inline-flex items-center justify-center shrink-0">
              {i + 1}
            </span>
            <div className="text-sm sm:text-base font-bold text-[#1F242B] leading-loose">
              <Rich text={q.question} plain={plain} />
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))}
            className="tactile-btn tactile-btn-soft min-h-[44px] px-4 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            data-testid="summary-check-toggle"
          >
            {open[i] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            <span>{open[i] ? "إخفاء الإجابة" : "اعرف إجابتك"}</span>
          </button>
          {open[i] && (
            <div className="rounded-xl bg-[#146B5E]/10 border border-[#146B5E]/30 p-3 text-sm font-bold text-[#0F5147] leading-loose">
              <Rich text={q.answer} plain={plain} />
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

function SummaryBody({ content }: { content: LessonSummaryContent }) {
  const kind: SummaryKind = content.kind || "math";
  const L = SUMMARY_KIND_LABELS[kind];
  const math = kind === "math";
  const plain = !math;
  return (
    <div className="space-y-7" data-testid="summary-body" data-summary-kind={kind}>
      <section className="space-y-3">
        <SectionTitle icon={<Lightbulb className="w-4 h-4" />} title="الفكرة ببساطة" />
        <div className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-4 sm:p-5 space-y-3 text-sm sm:text-base font-semibold text-[#2B313A] leading-[2]">
          <Rich text={content.idea} plain={plain} />
        </div>
      </section>

      {content.vocab && content.vocab.length > 0 && (
        <section className="space-y-3" data-testid="summary-vocab">
          <SectionTitle icon={<BookOpen className="w-4 h-4" />} title={L.vocab} count={content.vocab.length} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {content.vocab.map((v, i) => (
              <div key={i} className="rounded-2xl border-2 border-[#C44A20]/20 bg-[#FFF8F2] p-3.5 space-y-1">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <bdi dir="auto" className="text-base sm:text-lg font-extrabold text-[#8F3512]">
                    {v.word.replace(/`/g, "")}
                  </bdi>
                  <span className="text-sm font-bold text-[#1F242B]">{v.meaning}</span>
                </div>
                {v.example && (
                  <bdi dir="auto" className="block text-sm font-semibold text-[#5C6370] leading-relaxed">
                    {v.example.replace(/`/g, "")}
                  </bdi>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <SectionTitle icon={<Ruler className="w-4 h-4" />} title={L.rules} count={content.rules.length} />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {content.rules.map((r, i) => (
            <div key={i} className="rounded-2xl border-2 border-[#2457A7]/25 bg-[#2457A7]/5 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#2457A7]">
                <span className="w-6 h-6 rounded-full bg-[#2457A7] text-white text-xs inline-flex items-center justify-center shrink-0">
                  {i + 1}
                </span>
                <span>{r.name}</span>
              </div>
              <div className="text-sm font-bold text-[#1F242B] leading-loose">
                <Rich text={r.statement} plain={plain} />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <SectionTitle icon={<PencilLine className="w-4 h-4" />} title={L.examples} count={content.examples.length} />
        <div className="space-y-4">
          {content.examples.map((ex, i) => (
            <div key={i} className="rounded-2xl border-2 border-[#E4D9C8] bg-[#FFFDF9] overflow-hidden" data-testid="summary-example">
              <div className="bg-[#C44A20]/10 px-4 py-3 text-sm sm:text-base font-extrabold text-[#8F3512] leading-loose">
                <span className="me-2">
                  {L.exampleWord} {i + 1}:
                </span>
                <Rich text={ex.problem} className="inline" plain={plain} />
              </div>
              {ex.steps.length > 0 && (
                <ol className="p-4 space-y-2.5">
                  {ex.steps.map((s, k) => (
                    <li key={k} className="flex gap-3 items-start">
                      <span className="w-6 h-6 mt-1 rounded-full bg-[#E4D9C8] text-[#1F242B] text-xs font-extrabold inline-flex items-center justify-center shrink-0">
                        {math ? k + 1 : "•"}
                      </span>
                      <div className="text-sm font-semibold text-[#2B313A] leading-loose">
                        <Rich text={s} plain={plain} />
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              {ex.answer && (
                <div className="m-4 mt-0 rounded-xl bg-[#146B5E]/10 border border-[#146B5E]/30 px-3 py-2.5 text-sm font-extrabold text-[#0F5147] flex items-start gap-2 leading-loose">
                  <Check className="w-4 h-4 mt-1.5 shrink-0" />
                  <span className="me-1">{L.answer}{math ? ":" : ""}</span>
                  <Rich text={ex.answer} className="inline" plain={plain} />
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {content.mistakes.length > 0 && (
        <section className="space-y-3">
          <SectionTitle icon={<AlertTriangle className="w-4 h-4" />} title="أخطاء شائعة خلّي بالك منها" count={content.mistakes.length} />
          <div className="space-y-3">
            {content.mistakes.map((m, i) => (
              <div key={i} className="rounded-2xl border border-[#E4D9C8] bg-[#FFFDF9] p-4 space-y-2">
                <div className="flex gap-2 items-start text-sm font-bold text-[#A02C2C] leading-loose">
                  <X className="w-4 h-4 mt-1.5 shrink-0" />
                  <div>
                    <Rich text={m.mistake} plain={plain} />
                  </div>
                </div>
                <div className="flex gap-2 items-start text-sm font-bold text-[#0F5147] leading-loose">
                  <Check className="w-4 h-4 mt-1.5 shrink-0" />
                  <div>
                    <Rich text={m.correction} plain={plain} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <SectionTitle icon={<ListChecks className="w-4 h-4" />} title="اختبر نفسك" count={content.check.length} />
        <p className="text-xs font-bold text-[#5C6370]">
          {math ? "حاول تحل الأول على ورقة، وبعدين دوس «اعرف إجابتك»." : "فكّر في الإجابة الأول، وبعدين دوس «اعرف إجابتك»."}
        </p>
        <SelfCheck items={content.check} plain={plain} />
      </section>
    </div>
  );
}

export function LessonSummaryPanel({ folderId }: { folderId: string }) {
  const [data, setData] = useState<SummaryPayload | null>(null);
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/folders/${folderId}/summary`, { cache: "no-store" });
      if (!res.ok) return;
      setData((await res.json()) as SummaryPayload);
    } catch {
      // panel simply stays hidden
    }
  }, [folderId]);

  useEffect(() => {
    setData(null);
    setError("");
    void load();
  }, [load]);

  const generate = async () => {
    if (data?.summary && !window.confirm("هتتولّد نسخة جديدة وتحل محل الملخص الحالي. تكمل؟")) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/folders/${folderId}/summary`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "تعذر توليد الملخص");
      await load();
      setOpen(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر توليد الملخص");
    } finally {
      setBusy(false);
    }
  };

  if (!data || !data.supported) return null;
  const has = Boolean(data.summary);
  if (!has && !data.canGenerate) return null;
  const canRegen = has && data.canRegenerate;

  return (
    <section className="mb-8 tactile-card rounded-3xl p-4 sm:p-6 space-y-5" data-testid="lesson-summary">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#C44A20]" />
            <span>اشرح لي الدرس</span>
          </h2>
          <p className="text-xs sm:text-sm font-bold text-[#5C6370] mt-0.5">
            {has ? "اقرأ الشرح الأول وبعدين ابدأ البطاقات والأسئلة." : "ملخص شرح كامل للدرس: الفكرة والمعاني والأمثلة واختبار سريع."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(canRegen || (!has && data.canGenerate)) && (
            <button
              type="button"
              onClick={generate}
              disabled={busy}
              data-testid="summary-generate"
              className="tactile-btn tactile-btn-primary min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : has ? <RefreshCw className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
              <span>{busy ? "بيتولّد... ممكن ياخد دقيقة" : has ? "إعادة توليد الملخص" : "ولّد ملخص الدرس"}</span>
            </button>
          )}
          {has && (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="tactile-btn tactile-btn-soft min-h-[44px] px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              <span>{open ? "إخفاء" : "عرض"}</span>
            </button>
          )}
        </div>
      </div>
      {error && <div className="rounded-xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 p-3 text-sm font-bold text-[#A02C2C]">{error}</div>}
      {has && open && data.summary && <SummaryBody content={data.summary.content} />}
    </section>
  );
}
