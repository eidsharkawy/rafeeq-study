"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  ListChecks,
  Loader2,
  PencilLine,
  RefreshCw,
  Ruler,
  Sparkles,
  Lightbulb,
  X,
} from "lucide-react";
import { ReportButton } from "@/components/ReportButton";
import { SummaryAudioPlayer, type SummaryAudioPayload } from "@/components/SummaryAudioPlayer";
import {
  getAdjacentSummaryTabs,
  getSummaryTabOrder,
  type SummarySectionId,
} from "@/lib/folder-tabs-core";
import { SUMMARY_KIND_LABELS, type LessonSummaryContent, type SummaryKind } from "@/lib/lesson-summary-core";

interface SummaryPayload {
  supported: boolean;
  kind?: SummaryKind | null;
  pending?: boolean;
  hasEnoughContext?: boolean;
  summary: { content: LessonSummaryContent; updatedAt: string } | null;
  audio?: SummaryAudioPayload | null;
  canGenerate: boolean;
  canRegenerate: boolean;
}

/**
 * Block types. The stored JSON already separates them (idea / rules / examples / mistakes / check),
 * so no markup convention is needed: the type comes from the field. Colors live in globals.css
 * (`.sum-block[data-type=...]`), each type also has its own icon and Arabic label (never color alone).
 */
type BlockType = "definition" | "rule" | "example" | "mistake" | "check";
const BLOCKS: Record<BlockType, { label: string; plural: string; Icon: React.ComponentType<{ className?: string }> }> = {
  definition: { label: "تعريف", plural: "تعريف", Icon: BookOpen },
  rule: { label: "قاعدة", plural: "القواعد", Icon: Ruler },
  example: { label: "مثال", plural: "أمثلة", Icon: PencilLine },
  mistake: { label: "خطأ شائع", plural: "أخطاء شائعة", Icon: AlertTriangle },
  check: { label: "اختبر نفسك", plural: "اختبر نفسك", Icon: ListChecks },
};

function BlockLabel({ type, suffix, label: custom }: { type: BlockType; suffix?: string; label?: string }) {
  const { label: base, Icon } = BLOCKS[type];
  const label = custom || base;
  return (
    <span className="sum-label">
      <Icon className="w-4 h-4" />
      <span>{label}</span>
      {suffix ? <span className="sum-label-n">{suffix}</span> : null}
    </span>
  );
}

const ARROWS = /\s*(?:⟶|⟵|⟹|→|←|⇒|->)\s*/;
const HAS_ARABIC = /[\u0600-\u06FF]/;

/** `طن ← كيلوغرام ← جرام` (an Arabic word chain with arrows) becomes a centered chip row. */
function flowParts(seg: string): string[] | null {
  if (!HAS_ARABIC.test(seg) || !ARROWS.test(seg)) return null;
  const parts = seg.split(ARROWS).map((s) => s.trim());
  return parts.length >= 2 && parts.every(Boolean) ? parts : null;
}

function Flow({ parts }: { parts: string[] }) {
  return (
    <div className="sum-flow" role="group" aria-label={parts.join("، ثم ")}>
      {parts.map((p, i) => (
        <span key={i} className="sum-flow-item">
          {i > 0 && <ArrowLeft className="sum-flow-arrow" aria-hidden="true" />}
          <span className="sum-chip">{p}</span>
        </span>
      ))}
    </div>
  );
}

/** Plain text with **key terms** highlighted (optional marker; old summaries simply have none). */
function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*\n]+\*\*)/g).map((s, i) =>
        s.length > 4 && s.startsWith("**") && s.endsWith("**") ? (
          <mark key={i} className="sum-key">
            {s.slice(2, -2)}
          </mark>
        ) : (
          <React.Fragment key={i}>{s.replace(/\*\*/g, "").replace(/`/g, "")}</React.Fragment>
        )
      )}
    </>
  );
}

/** Inside a chip, each Arabic run (units like كجم) is isolated so `3 كجم = 3 × 1000` keeps its left-to-right order. */
function ChipText({ text }: { text: string }) {
  return (
    <>
      {text.split(/([\u0600-\u06FF]+(?:\s+[\u0600-\u06FF]+)*)/g).map((seg, i) =>
        HAS_ARABIC.test(seg) ? (
          <bdi key={i} dir="rtl">
            {seg}
          </bdi>
        ) : (
          <React.Fragment key={i}>{seg}</React.Fragment>
        )
      )}
    </>
  );
}

/** Text with `math` segments rendered as left-to-right chips so equations read correctly inside Arabic. */
function Rich({ text, className = "", plain = false }: { text: string; className?: string; plain?: boolean }) {
  const paragraphs = text.split(/\n{2,}|\n/).filter((p) => p.trim().length > 0);
  return (
    <>
      {paragraphs.map((p, i) => {
        const solo = p.trim().match(/^`([^`]+)`$/);
        const parts = solo && !plain ? flowParts(solo[1]) : null;
        if (parts) return <Flow key={i} parts={parts} />;
        return (
          <p key={i} className={className}>
            {p.split(/(`[^`]+`)/g).map((seg, j) =>
              seg.startsWith("`") && seg.endsWith("`") && seg.length > 2 ? (
                <bdi key={j} dir="ltr" className={plain ? "en-expr" : "math-expr"}>
                  {plain ? seg.slice(1, -1) : <ChipText text={seg.slice(1, -1)} />}
                </bdi>
              ) : (
                <Inline key={j} text={seg} />
              )
            )}
          </p>
        );
      })}
    </>
  );
}

/** A rule named «الاختصارات» whose lines look like `كجم = كيلوغرام` is shown as a small 2-column table. */
function abbreviationPairs(name: string, statement: string): Array<[string, string]> | null {
  if (!/اختصار/.test(name)) return null;
  const lines = statement.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const pairs = lines.map((l) => l.replace(/`/g, "").match(/^(.{1,14}?)\s*(?:=|:|：)\s*(.{1,40})$/));
  if (lines.length === 0 || pairs.some((m) => !m)) return null;
  return pairs.map((m) => [m![1].trim(), m![2].trim()] as [string, string]);
}

function AbbrTable({ pairs }: { pairs: Array<[string, string]> }) {
  return (
    <dl className="sum-abbr">
      {pairs.map(([abbr, meaning], i) => (
        <div key={i} className="sum-abbr-cell">
          <dt>{abbr}</dt>
          <dd>{meaning}</dd>
        </div>
      ))}
    </dl>
  );
}

function SectionHeading({ id, n, title, count }: { id: string; n: number; title: string; count?: number }) {
  return (
    <h3 id={id} className="sum-h2">
      <span className="sum-num" aria-hidden="true">
        {n}
      </span>
      <span>{title}</span>
      {count ? <span className="sum-count">{count}</span> : null}
      <span className="sum-h2-line" aria-hidden="true" />
    </h3>
  );
}

function SelfCheck({ items, plain }: { items: LessonSummaryContent["check"]; plain: boolean }) {
  const [open, setOpen] = useState<Record<number, boolean>>({});
  return (
    <ol className="space-y-3" data-testid="summary-check">
      {items.map((q, i) => (
        <li key={i} className="sum-block" data-type="check">
          <BlockLabel type="check" suffix={`سؤال ${i + 1}`} />
          <div className="sum-text font-bold mt-2">
            <Rich text={q.question} plain={plain} />
          </div>
          <button
            type="button"
            onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))}
            aria-expanded={Boolean(open[i])}
            aria-controls={`sum-answer-${i}`}
            className="sum-reveal"
            data-testid="summary-check-toggle"
          >
            {open[i] ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            <span>{open[i] ? "إخفاء الإجابة" : "اعرف إجابتك"}</span>
          </button>
          <div id={`sum-answer-${i}`} hidden={!open[i]} className="sum-answer">
            <span className="sum-answer-label">
              <CheckCircle2 className="w-4 h-4" />
              <span>الإجابة</span>
            </span>
            <div className="sum-text font-bold">
              <Rich text={q.answer} plain={plain} />
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function SummaryBody({
  content,
  resetKey,
}: {
  content: LessonSummaryContent;
  resetKey?: string;
}) {
  const kind: SummaryKind = content.kind || "math";
  const L = SUMMARY_KIND_LABELS[kind];
  const math = kind === "math";
  const plain = !math;
  const ruleLabel = math || kind === "english" ? "قاعدة" : "معلومة مهمة";
  const hasVocab = Boolean(content.vocab && content.vocab.length > 0);
  const hasMistakes = content.mistakes.length > 0;

  const order = getSummaryTabOrder({ hasVocab, hasMistakes });
  const [activeTab, setActiveTab] = useState<SummarySectionId>("sum-idea");
  const [showAll, setShowAll] = useState(false);

  // A new resetKey (another lesson) restarts on the first tab: re-derive
  // during render (prev-prop pattern) instead of resetting in an effect.
  const [prevResetKey, setPrevResetKey] = useState(resetKey);
  if (prevResetKey !== resetKey) {
    setPrevResetKey(resetKey);
    setActiveTab("sum-idea");
    setShowAll(false);
  }

  const effectiveTab: SummarySectionId = order.includes(activeTab) ? activeTab : "sum-idea";

  const metaBySection: Record<
    SummarySectionId,
    { n: number; type: BlockType; chip: string; heading: string; count?: number }
  > = {
    "sum-idea": { n: 1, type: "definition", chip: "الفكرة", heading: "الفكرة ببساطة" },
    "sum-vocab": {
      n: order.indexOf("sum-vocab") + 1 || 2,
      type: "definition",
      chip: "كلمات",
      heading: L.vocab,
      count: content.vocab?.length,
    },
    "sum-rules": {
      n: order.indexOf("sum-rules") + 1,
      type: "rule",
      chip: math ? "القواعد" : "أهم ما نتعلمه",
      heading: L.rules,
      count: content.rules.length,
    },
    "sum-examples": {
      n: order.indexOf("sum-examples") + 1,
      type: "example",
      chip: "أمثلة",
      heading: L.examples,
      count: content.examples.length,
    },
    "sum-mistakes": {
      n: order.indexOf("sum-mistakes") + 1,
      type: "mistake",
      chip: "أخطاء شائعة",
      heading: "أخطاء شائعة خلّي بالك منها",
      count: content.mistakes.length,
    },
    "sum-check": {
      n: order.indexOf("sum-check") + 1,
      type: "check",
      chip: "اختبر نفسك",
      heading: "اختبر نفسك",
      count: content.check.length,
    },
  };

  const adj = getAdjacentSummaryTabs(order, effectiveTab);
  const showSection = (id: SummarySectionId) => showAll || effectiveTab === id;

  return (
    <div className="space-y-6" data-testid="summary-body" data-summary-kind={kind}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="sum-toc flex-1 min-w-0" role="tablist" aria-label="أقسام الملخص">
          {order.map((id) => {
            const item = metaBySection[id];
            const { Icon } = BLOCKS[item.type];
            const selected = !showAll && effectiveTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  setShowAll(false);
                  setActiveTab(id);
                }}
                className="sum-toc-chip"
                data-type={item.type}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.chip}</span>
                {item.count ? <span className="sum-toc-count">{item.count}</span> : null}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          data-testid="summary-toggle-all"
          className="tactile-btn tactile-btn-soft min-h-[40px] px-3.5 rounded-full text-xs font-extrabold shrink-0 self-end sm:self-auto cursor-pointer"
        >
          {showAll ? "عرض بالتبويبات" : "عرض الكل"}
        </button>
      </div>

      {showSection("sum-idea") && (
        <section className="space-y-3">
          <SectionHeading
            id="sum-idea"
            n={metaBySection["sum-idea"].n}
            title={metaBySection["sum-idea"].heading}
          />
          <div className="sum-block" data-type="definition">
            <BlockLabel type="definition" />
            <div className="sum-text mt-2 space-y-2">
              <Rich text={content.idea} plain={plain} />
            </div>
          </div>
        </section>
      )}

      {hasVocab && content.vocab && showSection("sum-vocab") && (
        <section className="space-y-3" data-testid="summary-vocab">
          <SectionHeading
            id="sum-vocab"
            n={metaBySection["sum-vocab"].n}
            title={metaBySection["sum-vocab"].heading}
            count={content.vocab.length}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {content.vocab.map((v, i) => (
              <div key={i} className="sum-block" data-type="definition">
                <BlockLabel type="definition" />
                <div className="sum-vocab-row">
                  <bdi dir="auto" className="sum-vocab-word">
                    {v.word.replace(/`/g, "")}
                  </bdi>
                  <span className="sum-vocab-meaning">{v.meaning}</span>
                </div>
                {v.example && (
                  <bdi dir="auto" className="sum-vocab-example">
                    {v.example.replace(/`/g, "")}
                  </bdi>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {showSection("sum-rules") && (
        <section className="space-y-3">
          <SectionHeading
            id="sum-rules"
            n={metaBySection["sum-rules"].n}
            title={metaBySection["sum-rules"].heading}
            count={content.rules.length}
          />
          <div className="grid grid-cols-1 md:grid-cols-2 md:grid-flow-row-dense gap-3">
            {content.rules.map((r, i) => {
              const pairs = abbreviationPairs(r.name, r.statement);
              const wide =
                !plain &&
                r.statement.split(/\n/).some((l) => {
                  const m = l.trim().match(/^`([^`]+)`$/);
                  return Boolean(m && flowParts(m[1]));
                });
              return (
                <div key={i} className={`sum-block ${wide ? "md:col-span-2" : ""}`} data-type="rule">
                  <BlockLabel type="rule" label={ruleLabel} suffix={`${i + 1}/${content.rules.length}`} />
                  <h4 className="sum-title">{r.name}</h4>
                  {pairs ? (
                    <AbbrTable pairs={pairs} />
                  ) : (
                    <div className="sum-text space-y-1">
                      <Rich text={r.statement} plain={plain} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {showSection("sum-examples") && (
        <section className="space-y-3">
          <SectionHeading
            id="sum-examples"
            n={metaBySection["sum-examples"].n}
            title={metaBySection["sum-examples"].heading}
            count={content.examples.length}
          />
          <div className="space-y-4">
            {content.examples.map((ex, i) => (
              <div key={i} className="sum-block" data-type="example" data-testid="summary-example">
                <BlockLabel type="example" label={L.exampleWord} suffix={String(i + 1)} />
                <div className="sum-text sum-problem">
                  <Rich text={ex.problem} plain={plain} />
                </div>
                {ex.steps.length > 0 && (
                  <ol className="sum-steps">
                    {ex.steps.map((s, k) => (
                      <li key={k}>
                        <span className="sum-step-n" aria-hidden="true">
                          {math ? k + 1 : "•"}
                        </span>
                        <div className="sum-text">
                          <Rich text={s} plain={plain} />
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
                {ex.answer && (
                  <div className="sum-result">
                    <Check className="w-5 h-5 shrink-0" />
                    <span className="font-extrabold">
                      {L.answer}
                      {math ? ":" : ""}
                    </span>
                    <div className="sum-text font-extrabold">
                      <Rich text={ex.answer} className="inline" plain={plain} />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {hasMistakes && showSection("sum-mistakes") && (
        <section className="space-y-3">
          <SectionHeading
            id="sum-mistakes"
            n={metaBySection["sum-mistakes"].n}
            title={metaBySection["sum-mistakes"].heading}
            count={content.mistakes.length}
          />
          <div className="space-y-3">
            {content.mistakes.map((m, i) => (
              <div key={i} className="sum-block" data-type="mistake">
                <BlockLabel type="mistake" />
                <div className="sum-pair">
                  <span className="sum-tag sum-tag-bad">
                    <X className="w-4 h-4" />
                    <span>الغلط</span>
                  </span>
                  <div className="sum-text">
                    <Rich text={m.mistake} plain={plain} />
                  </div>
                </div>
                <div className="sum-pair">
                  <span className="sum-tag sum-tag-good">
                    <Check className="w-4 h-4" />
                    <span>الصح</span>
                  </span>
                  <div className="sum-text">
                    <Rich text={m.correction} plain={plain} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {showSection("sum-check") && (
        <section className="space-y-3">
          <SectionHeading
            id="sum-check"
            n={metaBySection["sum-check"].n}
            title={metaBySection["sum-check"].heading}
            count={content.check.length}
          />
          <p className="sum-hint">
            {math ? "حاول تحل الأول على ورقة، وبعدين دوس «اعرف إجابتك»." : "فكّر في الإجابة الأول، وبعدين دوس «اعرف إجابتك»."}
          </p>
          <SelfCheck items={content.check} plain={plain} />
        </section>
      )}

      {!showAll && (
        <div className="sum-step-nav">
          <div>
            {adj.prev && (
              <button
                type="button"
                onClick={() => setActiveTab(adj.prev!)}
                className="tactile-btn tactile-btn-soft min-h-[44px] px-4 rounded-xl text-sm font-extrabold cursor-pointer"
              >
                السابق: {metaBySection[adj.prev].chip}
              </button>
            )}
          </div>
          <span className="text-xs font-extrabold text-[#5C6370] tabular-nums">
            {adj.index + 1} / {adj.total}
          </span>
          <div>
            {adj.next && (
              <button
                type="button"
                onClick={() => setActiveTab(adj.next!)}
                className="tactile-btn tactile-btn-primary min-h-[44px] px-4 rounded-xl text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>التالي: {metaBySection[adj.next].chip}</span>
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function SummaryHeader({
  folderId,
  has,
  pending,
  lacksContext,
  open,
  busy,
  canGenerate,
  canRegen,
  onGenerate,
  onToggle,
}: {
  folderId: string;
  has: boolean;
  pending: boolean;
  lacksContext: boolean;
  open: boolean;
  busy: boolean;
  canGenerate: boolean;
  canRegen: boolean;
  onGenerate: () => void;
  onToggle: () => void;
}) {
  return (
    <div className="sum-head">
      <div className="flex items-center gap-3 min-w-0">
        <span className="sum-head-icon" aria-hidden="true">
          <Sparkles className="w-6 h-6" />
        </span>
        <div className="min-w-0">
          <h2 className="sum-head-title">اشرح لي الدرس</h2>
          <p className="sum-head-sub">
            {has ? "اقرأ الشرح الأول وبعدين ابدأ البطاقات والأسئلة." : "ملخص شرح كامل للدرس: الفكرة والمعاني والأمثلة واختبار سريع."}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!pending && (canRegen || (!has && canGenerate)) && (
          <button
            type="button"
            onClick={onGenerate}
            disabled={busy || lacksContext}
            data-testid="summary-generate"
            className="tactile-btn tactile-btn-primary min-h-[44px] px-4 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : has ? <RefreshCw className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
            <span>{busy ? "بيتولّد... ممكن ياخد دقيقة" : has ? "إعادة توليد الملخص" : "ولّد ملخص الدرس"}</span>
          </button>
        )}
        {has && <ReportButton itemType="summary" itemId={folderId} className="min-h-[44px] px-3 text-sm" />}
        {has && (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            className="tactile-btn tactile-btn-soft min-h-[44px] px-4 rounded-xl text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            <span>{open ? "إخفاء" : "عرض"}</span>
          </button>
        )}
      </div>
    </div>
  );
}

/** «مثال من الحياة»: نفس فكرة الدرس بمثال يومي، و«بسّط أكتر» لو لسه مش فاهم. */
function LifeExample({ folderId }: { folderId: string }) {
  const [level, setLevel] = useState<0 | 1 | 2>(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = async (next: 1 | 2) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/folders/${folderId}/summary/example`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ level: next }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "تعذر تجهيز المثال");
      setText(String(j.text || ""));
      setLevel(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تجهيز المثال");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3" data-testid="life-example">
      {level === 0 ? (
        <button
          type="button"
          onClick={() => load(1)}
          disabled={busy}
          data-testid="life-example-start"
          className="tactile-btn tactile-btn-soft min-h-[48px] px-5 rounded-2xl font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Lightbulb className="w-5 h-5 text-[#9A6B16]" />}
          اشرحها لي بمثال من الحياة
        </button>
      ) : (
        <div className="sum-block" data-type="example">
          <span className="sum-label">
            <Lightbulb className="w-4 h-4" />
            <span>{level === 2 ? "مثال أبسط" : "مثال من الحياة"}</span>
          </span>
          <div className="sum-text mt-2 whitespace-pre-line">{text}</div>
          {level === 1 && (
            <button
              type="button"
              onClick={() => load(2)}
              disabled={busy}
              data-testid="life-example-simpler"
              className="tactile-btn tactile-btn-soft min-h-[44px] px-4 mt-3 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lightbulb className="w-4 h-4 text-[#9A6B16]" />}
              لسه مش فاهم — بسّطها أكتر
            </button>
          )}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl bg-[#F8E9E8] border border-[#B42318]/30 p-3 text-[15px] font-bold text-[#B42318]">
          {error}
        </div>
      )}
    </div>
  );
}

export function LessonSummaryPanel({ folderId }: { folderId: string }) {
  // Payload and error are tagged with their folderId: switching folders
  // derives back to "not loaded / no error" during render instead of an
  // effect clearing the previous folder's state.
  const [loaded, setLoaded] = useState<{ folderId: string; data: SummaryPayload } | null>(null);
  const data = loaded && loaded.folderId === folderId ? loaded.data : null;
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorState, setErrorState] = useState<{ folderId: string; msg: string } | null>(null);
  const error = errorState && errorState.folderId === folderId ? errorState.msg : "";
  const setError = (msg: string) => setErrorState({ folderId, msg });

  const fetchSummary = useCallback(async (): Promise<SummaryPayload | null> => {
    const res = await fetch(`/api/folders/${folderId}/summary`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as SummaryPayload;
  }, [folderId]);

  const load = useCallback(async () => {
    try {
      const json = await fetchSummary();
      if (json) setLoaded({ folderId, data: json });
    } catch {
      // panel simply stays hidden
    }
  }, [fetchSummary, folderId]);

  useEffect(() => {
    let alive = true;
    fetchSummary()
      .then((json) => {
        if (alive && json) setLoaded({ folderId, data: json });
      })
      .catch(() => {
        // panel simply stays hidden
      });
    return () => {
      alive = false;
    };
  }, [fetchSummary, folderId]);

  useEffect(() => {
    if (!data?.pending || data?.summary) return;
    const t = setInterval(() => {
      void load();
    }, 6000);
    return () => clearInterval(t);
  }, [data?.pending, data?.summary, load]);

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

  const rebuildAudio = async () => {
    setError("");
    try {
      const res = await fetch(`/api/folders/${folderId}/summary/audio`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "تعذر تحديث الصوت");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تحديث الصوت");
    }
  };

  if (!data || !data.supported) return null;
  const has = Boolean(data.summary);
  const pending = Boolean(data.pending);
  const lacksContext = !has && !pending && data.canGenerate && data.hasEnoughContext === false;
  if (!has && !pending && !data.canGenerate) return null;
  const canRegen = has && data.canRegenerate;
  const kind: SummaryKind = data.summary?.content.kind || data.kind || "math";

  return (
    <section className="sum-panel mb-8" data-testid="lesson-summary" data-kind={kind}>
      <SummaryHeader
        folderId={folderId}
        has={has}
        pending={pending}
        lacksContext={lacksContext}
        open={open}
        busy={busy}
        canGenerate={data.canGenerate}
        canRegen={canRegen}
        onGenerate={generate}
        onToggle={() => setOpen((v) => !v)}
      />
      {error && (
        <div role="alert" className="rounded-xl bg-[#F8E9E8] border border-[#B42318]/30 p-3 text-[15px] font-bold text-[#B42318]">
          {error}
        </div>
      )}
      {pending && !has && (
        <div className="sum-audio" role="status" data-testid="summary-pending">
          <Loader2 className="w-5 h-5 animate-spin shrink-0" aria-hidden="true" />
          <span className="font-bold text-sm">
            جاري تجهيز شرح الدرس الآن... هيظهر هنا تلقائياً أول ما يخلص
          </span>
        </div>
      )}
      {lacksContext && (
        <p className="text-sm font-bold text-[#5C6370]">
          ضيف بطاقات أو أسئلة أو مصدر للدرس الأول علشان نقدر نولّد الشرح.
        </p>
      )}
      {has && (
        <SummaryAudioPlayer
          folderId={folderId}
          audio={data.audio}
          onPoll={() => void load()}
          canRebuild={data.canRegenerate}
          onRebuild={rebuildAudio}
        />
      )}
      {has && open && data.summary && <SummaryBody content={data.summary.content} resetKey={folderId} />}
      {has && open && <LifeExample folderId={folderId} />}
    </section>
  );
}
