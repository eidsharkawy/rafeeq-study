"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowRight,
  Bot,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Lightbulb,
  Loader2,
  NotebookPen,
  PenLine,
  RefreshCw,
  Send,
  Sparkles,
  Trophy,
  User,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { HomeworkAnnotator } from "@/components/HomeworkAnnotator";
import { RetryCard } from "@/components/RetryCard";
import {
  compressImage,
  formatRiyadhDate,
  isLatin,
  MODE_LABELS,
  SUBJECT_LABELS,
  type HwQuestion,
  type HwSession,
} from "@/lib/homework-client";

type ApiError = { message: string; quota: boolean };

function Q({ text, className = "" }: { text: string; className?: string }) {
  const ltr = isLatin(text);
  return (
    <div dir={ltr ? "ltr" : "rtl"} className={`whitespace-pre-wrap leading-relaxed ${ltr ? "font-english text-left" : ""} ${className}`}>
      {text}
    </div>
  );
}

function ErrorBox({ error, onClose }: { error: ApiError; onClose?: () => void }) {
  return (
    <div
      role="alert"
      className={`rounded-2xl px-4 py-3 text-sm font-bold flex items-start justify-between gap-3 ${
        error.quota
          ? "bg-[#9A6B16]/10 border border-[#9A6B16]/30 text-[#6E4C0F]"
          : "bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-[#A12F2F]"
      }`}
    >
      <span className="leading-relaxed">{error.message}</span>
      {onClose && (
        <button type="button" onClick={onClose} aria-label="إغلاق" className="shrink-0 w-11 h-11 -m-2 flex items-center justify-center cursor-pointer">
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

function PageImages({ session }: { session: HwSession }) {
  const pages = session.images.filter((i) => i.kind === "page");
  if (pages.length === 0) return null;
  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {pages.map((img) => (
        <a
          key={img.index}
          href={`/api/homework/${session.id}/image?i=${img.index}`}
          target="_blank"
          rel="noreferrer"
          className="shrink-0 w-16 h-20 sm:w-20 sm:h-24 rounded-xl overflow-hidden border-2 border-[#E4D9C8] bg-[#F2EADB]"
          aria-label="افتح صورة الواجب"
        >
          <img src={`/api/homework/${session.id}/image?i=${img.index}`} alt="صفحة الواجب" className="w-full h-full object-cover" />
        </a>
      ))}
    </div>
  );
}

function SolutionCard({ q }: { q: HwQuestion }) {
  if (!q.solution) return null;
  return (
    <div className="rounded-2xl bg-[#146B5E]/8 border border-[#146B5E]/25 p-4 space-y-2">
      <div className="text-xs font-extrabold text-[#146B5E]">الحل</div>
      <ol className="list-decimal pr-5 space-y-1 text-sm text-[#1F242B]">
        {q.solution.steps.map((s, i) => (
          <li key={i}>
            <Q text={s} />
          </li>
        ))}
      </ol>
      <div className="text-sm font-extrabold text-[#146B5E] flex flex-wrap items-center gap-1.5">
        <span>الإجابة:</span>
        <Q text={q.solution.final_answer} />
      </div>
    </div>
  );
}

export default function HomeworkSessionPage() {
  const params = useParams<{ id: string }>();
  const id = String(params?.id || "");
  const [session, setSession] = useState<HwSession | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState<string>("");
  const [error, setError] = useState<ApiError | null>(() => {
    // Error from the first read attempt (right after upload), handed over
    // by the upload page through sessionStorage (consumed once, here).
    try {
      const raw = sessionStorage.getItem(`hw-err-${id}`);
      if (raw) {
        sessionStorage.removeItem(`hw-err-${id}`);
        return JSON.parse(raw) as ApiError;
      }
    } catch {
      // ignore storage errors
    }
    return null;
  });
  const [hasWriting, setHasWriting] = useState(false);
  const [showPad, setShowPad] = useState<boolean | null>(null);

  const fetchSession = useCallback(
    () =>
      fetch(`/api/homework/${id}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((j) => j.session as HwSession),
    [id]
  );

  const applySession = useCallback((s: HwSession) => {
    setSession(s);
    const writing = Object.values(s.annotations?.pages || {}).some((l) => l.length > 0);
    setHasWriting(writing);
    setShowPad((v) => (v === null ? writing || s.mode === "solo" || s.status === "new" : v));
  }, []);

  const load = useCallback(() => {
    setLoadFailed(false);
    fetchSession()
      .then((s) => applySession(s))
      .catch(() => setLoadFailed(true));
  }, [fetchSession, applySession]);

  const [prevIdKey, setPrevIdKey] = useState(id);
  if (prevIdKey !== id) {
    setPrevIdKey(id);
    setLoadFailed(false);
  }

  useEffect(() => {
    let cancelled = false;
    fetchSession()
      .then((s) => {
        if (!cancelled) applySession(s);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchSession, applySession]);

  const act = useCallback(
    async (action: string, extra: Record<string, unknown> = {}, busyKey = action): Promise<boolean> => {
      setBusy(busyKey);
      setError(null);
      try {
        const res = await fetch(`/api/homework/${id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, ...extra }),
        });
        const j = await res.json().catch(() => ({}));
        if (j.session) setSession(j.session);
        const msg = j.error || j.aiError;
        if (msg) setError({ message: msg, quota: Boolean(j.quota) });
        return res.ok && !msg;
      } catch {
        setError({ message: "في مشكلة في النت، جرّب تاني", quota: false });
        return false;
      } finally {
        setBusy("");
      }
    },
    [id]
  );

  return (
    <AppShell>
      <div className="mb-4">
        <Link href="/homework" className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-bold text-[#5C6370] hover:text-[#1F242B]">
          <ArrowRight className="w-4 h-4" />
          <span>واجباتي</span>
        </Link>
      </div>

      {loadFailed ? (
        <RetryCard title="الواجب" onRetry={load} />
      ) : !session ? (
        <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />
      ) : (
        <div className="space-y-5 pb-6">
          <section className="tactile-card rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#C44A20]/10 text-[#C44A20] text-xs font-bold">
                <NotebookPen className="w-3.5 h-3.5" />
                <span>{SUBJECT_LABELS[session.subject] || "واجب"}</span>
                {session.mode && <span>• {MODE_LABELS[session.mode]}</span>}
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#1F242B]">{session.title || "واجب جديد"}</h1>
              <div className="text-xs text-[#5C6370]">{formatRiyadhDate(session.created_at)}</div>
            </div>
            <PageImages session={session} />
          </section>

          {error && <ErrorBox error={error} onClose={() => setError(null)} />}

          {session.images.some((i) => i.kind === "page") &&
            (showPad ? (
              <HomeworkAnnotator
                sessionId={session.id}
                pageIndexes={session.images.filter((i) => i.kind === "page").map((i) => i.index)}
                initial={session.annotations}
                onSavedChange={setHasWriting}
              />
            ) : (
              <button
                type="button"
                onClick={() => setShowPad(true)}
                className="tactile-btn tactile-btn-soft w-full min-h-[52px] rounded-2xl text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <PenLine className="w-5 h-5 text-[#C44A20]" />
                <span>اكتب وحل على الصفحة نفسها</span>
              </button>
            ))}

          {session.status === "new" && (
            <section className="tactile-card rounded-3xl p-6 text-center space-y-4">
              <Bot className="w-12 h-12 text-[#C44A20] mx-auto" />
              <div className="font-extrabold text-lg text-[#1F242B]">صورة الواجب محفوظة ✅</div>
              <p className="text-sm text-[#5C6370]">رفيق لسه ما قراش الأسئلة. اضغط وهو يقراها.</p>
              <button
                type="button"
                onClick={() => act("extract")}
                disabled={!!busy}
                className="tactile-btn tactile-btn-primary min-h-[48px] px-6 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {busy === "extract" ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                <span>{busy === "extract" ? "رفيق بيقرا..." : "حاول تاني"}</span>
              </button>
            </section>
          )}

          {session.status === "ready" && !session.mode && <ModeChoice session={session} busy={busy} act={act} />}

          {session.status === "ready" && session.mode === "guided" && (
            <GuidedView session={session} busy={busy} act={act} />
          )}

          {session.status === "ready" && session.mode === "solo" && (
            <SoloView
              session={session}
              setSession={setSession}
              busy={busy}
              setBusy={setBusy}
              setError={setError}
              act={act}
              hasWriting={hasWriting}
            />
          )}

          {session.status === "done" && <ResultView session={session} />}
        </div>
      )}
    </AppShell>
  );
}

type ActFn = (action: string, extra?: Record<string, unknown>, busyKey?: string) => Promise<boolean>;

function ModeChoice({ session, busy, act }: { session: HwSession; busy: string; act: ActFn }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-extrabold text-[#1F242B]">
        لقيت {session.questions.length} سؤال. هتحلّهم إزاي؟
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => act("mode", { mode: "guided" }, "mode-guided")}
          disabled={!!busy}
          className="tactile-card tactile-card-interactive rounded-3xl p-6 text-right space-y-3 min-h-[160px] cursor-pointer disabled:opacity-60"
        >
          <div className="w-12 h-12 rounded-2xl bg-[#C44A20] text-[#FFFDF9] flex items-center justify-center">
            {busy === "mode-guided" ? <Loader2 className="w-6 h-6 animate-spin" /> : <Bot className="w-6 h-6" />}
          </div>
          <div className="text-xl font-extrabold text-[#1F242B]">حل مع رفيق</div>
          <p className="text-sm text-[#5C6370] leading-relaxed">
            رفيق يشرح لك خطوة صغيرة ويسألك تجرّب انت. مش هيقولك الإجابة على طول، ولو تعبت فيه زرار «وريني الحل».
          </p>
        </button>
        <button
          type="button"
          onClick={() => act("mode", { mode: "solo" }, "mode-solo")}
          disabled={!!busy}
          className="tactile-card tactile-card-interactive rounded-3xl p-6 text-right space-y-3 min-h-[160px] cursor-pointer disabled:opacity-60"
        >
          <div className="w-12 h-12 rounded-2xl bg-[#146B5E] text-[#FFFDF9] flex items-center justify-center">
            {busy === "mode-solo" ? <Loader2 className="w-6 h-6 animate-spin" /> : <User className="w-6 h-6" />}
          </div>
          <div className="text-xl font-extrabold text-[#1F242B]">هحل لوحدي</div>
          <p className="text-sm text-[#5C6370] leading-relaxed">
            اكتب إجاباتك أو صوّر الكراسة. لو وقفت خد «تلميح»، وفي الآخر اضغط «صحّحلي» ورفيق يصحّح ويقولك درجتك.
          </p>
        </button>
      </div>
      <ol className="tactile-card rounded-3xl p-5 space-y-2 list-decimal pr-9 text-sm text-[#1F242B]">
        {session.questions.map((q) => (
          <li key={q.index}>
            <Q text={q.text} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function GuidedView({ session, busy, act }: { session: HwSession; busy: string; act: ActFn }) {
  const firstOpen = session.questions.find((q) => !q.solved && !q.revealed)?.index ?? 0;
  const [current, setCurrent] = useState(firstOpen);
  const [message, setMessage] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const q = session.questions[current];
  const threadLen = q?.thread.length || 0;

  useEffect(() => {
    if (threadLen > 0) endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [threadLen]);

  if (!q) return null;
  const doneCount = session.questions.filter((x) => x.solved || x.revealed).length;

  const send = async () => {
    const text = message.trim();
    if (!text || busy) return;
    const ok = await act("guide", { index: current, message: text }, "guide");
    if (ok) setMessage("");
  };

  return (
    <section className="space-y-4">
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="الأسئلة">
        {session.questions.map((x) => (
          <button
            key={x.index}
            type="button"
            role="tab"
            aria-selected={x.index === current}
            onClick={() => setCurrent(x.index)}
            className={`shrink-0 min-w-[48px] min-h-[48px] px-3 rounded-2xl text-sm font-extrabold inline-flex items-center justify-center gap-1 border-2 cursor-pointer ${
              x.index === current
                ? "bg-[#1F242B] text-[#FFFDF9] border-[#1F242B]"
                : x.solved
                  ? "bg-[#146B5E]/10 text-[#146B5E] border-[#146B5E]/30"
                  : x.revealed
                    ? "bg-[#9A6B16]/10 text-[#9A6B16] border-[#9A6B16]/30"
                    : "bg-[#FFFDF9] text-[#1F242B] border-[#E4D9C8]"
            }`}
          >
            {x.solved && <CheckCircle2 className="w-4 h-4" />}
            <span>{x.index + 1}</span>
          </button>
        ))}
      </div>

      <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="text-xs font-extrabold text-[#5C6370]">
          سؤال {current + 1} من {session.questions.length}
        </div>
        <Q text={q.text} className="text-lg font-bold text-[#1F242B]" />
        {q.choices.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {q.choices.map((c, i) => (
              <span key={i} className="px-3 py-1.5 rounded-xl bg-[#F2EADB] border border-[#E4D9C8] text-sm font-bold">
                <Q text={c} />
              </span>
            ))}
          </div>
        )}

        <div className="space-y-3" aria-live="polite">
          {q.thread.length === 0 && (
            <button
              type="button"
              onClick={() => act("guide", { index: current, message: "" }, "guide")}
              disabled={!!busy}
              className="tactile-btn tactile-btn-primary w-full sm:w-auto min-h-[52px] px-6 rounded-2xl text-base font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              {busy === "guide" ? <Loader2 className="w-5 h-5 animate-spin" /> : <Sparkles className="w-5 h-5" />}
              <span>{busy === "guide" ? "رفيق بيفكر..." : "يلا نحل السؤال ده مع رفيق"}</span>
            </button>
          )}
          {q.thread.map((t, i) => (
            <div key={i} className={`flex items-end gap-2 ${t.role === "kid" ? "flex-row-reverse" : ""}`}>
              <div
                className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center ${
                  t.role === "kid" ? "bg-[#2457A7] text-[#FFFDF9]" : "bg-[#C44A20] text-[#FFFDF9]"
                }`}
              >
                {t.role === "kid" ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
              </div>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm sm:text-base ${
                  t.role === "kid" ? "bg-[#2457A7]/10 text-[#1F242B]" : "bg-[#F2EADB] text-[#1F242B]"
                }`}
              >
                <Q text={t.text} />
              </div>
            </div>
          ))}
          {busy === "guide" && q.thread.length > 0 && (
            <div className="flex items-center gap-2 text-sm text-[#5C6370]">
              <Loader2 className="w-4 h-4 animate-spin" /> رفيق بيفكر...
            </div>
          )}
          <div ref={endRef} />
        </div>

        {q.solved && (
          <div className="rounded-2xl bg-[#146B5E]/10 text-[#146B5E] px-4 py-3 text-sm font-extrabold flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5" /> حليت السؤال ده! 🎉
          </div>
        )}

        {q.thread.length > 0 && !q.solved && (
          <div className="flex gap-2 items-end">
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              rows={2}
              dir="auto"
              placeholder="اكتب محاولتك هنا..."
              className="flex-1 min-h-[52px] rounded-2xl border-2 border-[#E4D9C8] bg-[#FFFDF9] px-4 py-3 text-base focus:outline-none focus:border-[#C44A20]"
            />
            <button
              type="button"
              onClick={send}
              disabled={!!busy || !message.trim()}
              aria-label="ابعت"
              className="tactile-btn tactile-btn-primary w-[52px] h-[52px] rounded-2xl inline-flex items-center justify-center disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-5 h-5 -scale-x-100" />
            </button>
          </div>
        )}

        {q.revealed ? (
          <SolutionCard q={q} />
        ) : (
          !q.solved && (
            <button
              type="button"
              onClick={() => act("reveal", { index: current }, "reveal")}
              disabled={!!busy}
              className="tactile-btn tactile-btn-soft min-h-[44px] px-4 rounded-xl text-sm font-bold inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <Eye className="w-4 h-4" />
              <span>وريني الحل</span>
            </button>
          )
        )}

        {(q.solved || q.revealed) && current < session.questions.length - 1 && (
          <button
            type="button"
            onClick={() => setCurrent(current + 1)}
            className="tactile-btn tactile-btn-teal min-h-[48px] px-6 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            <span>السؤال اللي بعده</span>
          </button>
        )}
      </div>

      <div className="tactile-card rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm font-bold text-[#5C6370]">
          خلصت {doneCount} من {session.questions.length}
        </div>
        <button
          type="button"
          onClick={() => act("finish", {}, "finish")}
          disabled={!!busy}
          className="tactile-btn tactile-btn-primary min-h-[48px] px-6 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
        >
          {busy === "finish" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trophy className="w-4 h-4" />}
          <span>خلصت الواجب</span>
        </button>
      </div>
    </section>
  );
}

function SoloView({
  session,
  setSession,
  busy,
  setBusy,
  setError,
  act,
  hasWriting,
}: {
  session: HwSession;
  setSession: (s: HwSession) => void;
  busy: string;
  setBusy: (b: string) => void;
  setError: (e: ApiError | null) => void;
  act: ActFn;
  hasWriting: boolean;
}) {
  const [useWriting, setUseWriting] = useState(true);
  const [answers, setAnswers] = useState<Record<string, string>>(session.answers || {});
  const [photos, setPhotos] = useState<File[]>([]);
  const dirty = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const answeredPhotos = session.images.filter((i) => i.kind === "answer").length;

  // Autosave typed answers (no AI call) so nothing is lost if the page closes.
  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(() => {
      dirty.current = false;
      fetch(`/api/homework/${session.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "answers", answers }),
      }).catch(() => undefined);
    }, 1500);
    return () => clearTimeout(t);
  }, [answers, session.id]);

  const setAnswer = (i: number, v: string) => {
    dirty.current = true;
    setAnswers((prev) => ({ ...prev, [String(i)]: v }));
  };

  const hint = async (i: number) => {
    await act("hint", { index: i }, `hint-${i}`);
  };

  const check = async () => {
    if (busy) return;
    setBusy("check");
    setError(null);
    try {
      const form = new FormData();
      form.append("answers", JSON.stringify(answers));
      if (hasWriting && useWriting) form.append("useAnnotations", "1");
      for (const f of photos) form.append("answerImages", await compressImage(f), "answers.jpg");
      const res = await fetch(`/api/homework/${session.id}/check`, { method: "POST", body: form });
      const j = await res.json().catch(() => ({}));
      if (j.session) setSession(j.session);
      if (res.ok) setPhotos([]);
      if (j.error) setError({ message: j.error, quota: Boolean(j.quota) });
    } catch {
      setError({ message: "في مشكلة في النت، جرّب تاني", quota: false });
    } finally {
      setBusy("");
    }
  };

  const answeredCount = Object.values(answers).filter((v) => v.trim()).length;

  return (
    <section className="space-y-4">
      {session.questions.map((q) => {
        const key = String(q.index);
        const value = answers[key] || "";
        const hintsLeft = q.hints_total - q.hints_shown.length;
        return (
          <div key={q.index} className="tactile-card rounded-3xl p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2 min-w-0">
                <span className="shrink-0 w-8 h-8 rounded-full bg-[#1F242B] text-[#FFFDF9] text-sm font-extrabold flex items-center justify-center">
                  {q.index + 1}
                </span>
                <Q text={q.text} className="text-base sm:text-lg font-bold text-[#1F242B] pt-0.5" />
              </div>
            </div>

            {q.choices.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {q.choices.map((c, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setAnswer(q.index, value === c ? "" : c)}
                    aria-pressed={value === c}
                    className={`min-h-[48px] px-4 rounded-2xl border-2 text-sm font-bold cursor-pointer ${
                      value === c
                        ? "bg-[#146B5E] text-[#FFFDF9] border-[#146B5E]"
                        : "bg-[#FFFDF9] text-[#1F242B] border-[#E4D9C8] hover:border-[#146B5E]"
                    }`}
                  >
                    <Q text={c} />
                  </button>
                ))}
              </div>
            ) : (
              <textarea
                value={value}
                onChange={(e) => setAnswer(q.index, e.target.value)}
                rows={q.kind === "essay" ? 4 : 2}
                dir="auto"
                placeholder="اكتب إجابتك هنا (أو سيبها لو كتبتها في الكراسة وهتصوّرها)"
                className="w-full min-h-[52px] rounded-2xl border-2 border-[#E4D9C8] bg-[#FFFDF9] px-4 py-3 text-base focus:outline-none focus:border-[#146B5E]"
              />
            )}

            {q.hints_shown.length > 0 && (
              <ul className="space-y-2">
                {q.hints_shown.map((h, i) => (
                  <li key={i} className="rounded-2xl bg-[#9A6B16]/10 border border-[#9A6B16]/25 px-4 py-2.5 text-sm text-[#5A3F0B] flex gap-2">
                    <Lightbulb className="w-4 h-4 shrink-0 mt-0.5" />
                    <Q text={h} />
                  </li>
                ))}
              </ul>
            )}

            {q.hints_total > 0 && (
              <button
                type="button"
                onClick={() => hint(q.index)}
                disabled={!!busy || hintsLeft <= 0}
                className="tactile-btn tactile-btn-soft min-h-[44px] px-4 rounded-xl text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {busy === `hint-${q.index}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lightbulb className="w-4 h-4 text-[#9A6B16]" />}
                <span>{hintsLeft > 0 ? `تلميح (${q.hints_shown.length + 1}/${q.hints_total})` : "خلصت التلميحات"}</span>
              </button>
            )}
          </div>
        );
      })}

      <div className="tactile-card rounded-3xl p-5 space-y-4">
        <div>
          <div className="font-extrabold text-[#1F242B]">كتبت الحل في الكراسة؟</div>
          <p className="text-sm text-[#5C6370]">صوّر ورقة إجاباتك ورفيق هيقراها ويصحّحها.</p>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) setPhotos((p) => [...p, f].slice(0, Math.max(0, 3 - answeredPhotos)));
            e.target.value = "";
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={!!busy || photos.length + answeredPhotos >= 3}
            className="tactile-btn tactile-btn-soft min-h-[48px] px-4 rounded-2xl text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            <span>صوّر إجاباتي</span>
          </button>
          {photos.map((p, i) => (
            <span key={i} className="inline-flex items-center gap-1 px-3 min-h-[44px] rounded-xl bg-[#F2EADB] text-xs font-bold">
              صورة {i + 1}
              <button type="button" onClick={() => setPhotos((ps) => ps.filter((_, j) => j !== i))} aria-label="شيل الصورة" className="w-9 h-9 flex items-center justify-center cursor-pointer">
                <X className="w-4 h-4 text-[#C93B3B]" />
              </button>
            </span>
          ))}
          {answeredPhotos > 0 && <span className="text-xs text-[#5C6370]">محفوظ {answeredPhotos} صورة</span>}
        </div>
        {hasWriting && (
          <label className="flex items-center gap-3 min-h-[44px] cursor-pointer text-sm font-bold text-[#1F242B]">
            <input
              type="checkbox"
              checked={useWriting}
              onChange={(e) => setUseWriting(e.target.checked)}
              className="w-6 h-6 accent-[#146B5E] cursor-pointer"
            />
            <span>صحّح كمان من كتابتي على الصفحة ✍️</span>
          </label>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-sm font-bold text-[#5C6370]">
            جاوبت {answeredCount} من {session.questions.length}
          </div>
          <button
            type="button"
            onClick={check}
            disabled={
              !!busy || (answeredCount === 0 && photos.length === 0 && answeredPhotos === 0 && !(hasWriting && useWriting))
            }
            className="tactile-btn tactile-btn-primary min-h-[56px] px-8 rounded-2xl text-base font-extrabold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {busy === "check" ? <Loader2 className="w-5 h-5 animate-spin" /> : <ClipboardCheck className="w-5 h-5" />}
            <span>{busy === "check" ? "رفيق بيصحّح..." : "صحّحلي"}</span>
          </button>
        </div>
      </div>
    </section>
  );
}

const VERDICT_STYLE: Record<string, { label: string; cls: string }> = {
  correct: { label: "صح ✅", cls: "bg-[#146B5E]/10 text-[#146B5E] border-[#146B5E]/30" },
  partial: { label: "قربت 🟡", cls: "bg-[#9A6B16]/10 text-[#7A5410] border-[#9A6B16]/30" },
  wrong: { label: "نراجعه 🔁", cls: "bg-[#C93B3B]/10 text-[#A12F2F] border-[#C93B3B]/30" },
};

function ResultView({ session }: { session: HwSession }) {
  const r = session.result;
  const score = session.score ?? 0;
  const total = session.total ?? session.questions.length;
  return (
    <section className="space-y-4">
      <div className="tactile-card rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-6 text-center sm:text-right">
        <div
          className="w-32 h-32 shrink-0 rounded-full flex items-center justify-center"
          style={{ background: `conic-gradient(#146B5E ${score * 3.6}deg, #F2EADB 0deg)` }}
          aria-label={`الدرجة ${score}%`}
        >
          <div className="w-24 h-24 rounded-full bg-[#FFFDF9] flex flex-col items-center justify-center">
            <div className="text-3xl font-extrabold text-[#146B5E]">{score}%</div>
          </div>
        </div>
        <div className="space-y-2">
          <div className="text-2xl font-extrabold text-[#1F242B] flex items-center justify-center sm:justify-start gap-2">
            <Trophy className="w-6 h-6 text-[#9A6B16]" />
            <span>
              {r?.correct ?? 0} صح من {total}
            </span>
          </div>
          {r?.summary && <p className="text-sm sm:text-base text-[#5C6370] leading-relaxed">{r.summary}</p>}
          <div className="text-xs text-[#5C6370]">
            {MODE_LABELS[session.mode || "solo"]} • تلميحات: {session.hints_used} • حلول اتشافت: {session.solutions_shown}
          </div>
        </div>
      </div>

      {session.questions.map((q) => {
        const item = r?.items.find((it) => it.index === q.index);
        const v = VERDICT_STYLE[item?.verdict || "wrong"];
        const ans = session.answers[String(q.index)];
        return (
          <div key={q.index} className="tactile-card rounded-3xl p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2 min-w-0">
                <span className="shrink-0 w-8 h-8 rounded-full bg-[#1F242B] text-[#FFFDF9] text-sm font-extrabold flex items-center justify-center">
                  {q.index + 1}
                </span>
                <Q text={q.text} className="font-bold text-[#1F242B] pt-0.5" />
              </div>
              <span className={`shrink-0 px-3 py-1 rounded-full border text-xs font-extrabold ${v.cls}`}>{v.label}</span>
            </div>
            {ans && (
              <div className="text-sm text-[#1F242B] flex flex-wrap gap-1.5">
                <span className="font-bold text-[#5C6370]">إجابتك:</span>
                <Q text={ans} />
              </div>
            )}
            {item?.feedback && <div className="text-sm text-[#1F242B] bg-[#FAF6EE] rounded-2xl px-4 py-2.5">{item.feedback}</div>}
            {item?.verdict !== "correct" && <SolutionCard q={q} />}
          </div>
        );
      })}

      <Link
        href="/homework"
        className="tactile-btn tactile-btn-teal min-h-[52px] px-6 rounded-2xl text-base font-extrabold inline-flex items-center gap-2"
      >
        <Camera className="w-5 h-5" />
        <span>صوّر واجب جديد</span>
      </Link>
    </section>
  );
}
