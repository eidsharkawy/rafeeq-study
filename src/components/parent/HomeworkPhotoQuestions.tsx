"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Camera, CheckSquare, ImagePlus, Send, Square, Trash2 } from "lucide-react";

export interface HomeworkChildOpt {
  id: string;
  name: string;
  avatar: string;
  grade_level: string;
  library_id: string;
}
interface SubjectOpt {
  id: string;
  name: string;
  questions: number;
}
interface Proposal {
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
  kind: "mcq" | "true_false";
  approved: boolean;
}

const inputCls =
  "w-full px-3.5 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold text-[#1F242B] outline-none focus:border-[#2457A7]";

/**
 * Phase 6: homework photo -> proposed questions -> parent review/approve.
 * Proposals start UNapproved; only questions the parent explicitly approves
 * are sent, and the server re-checks the approval flag on every question.
 * The photo is previewed locally, sent to Google Gemini for reading, and is
 * not stored on the server. Pasted text is parsed locally by simple rules.
 */
export function HomeworkPhotoQuestions({
  kids,
  defaultChildId,
  onCreated,
  onCancel,
  variant = "homework",
}: {
  kids: HomeworkChildOpt[];
  defaultChildId: string;
  onCreated: (msg: string) => void;
  onCancel: () => void;
  /** "board": صورة سبورة الفصل — أسئلة مراجعة لنفس اليوم، نفس بوابة الاعتماد وعدم تخزين الصورة. */
  variant?: "homework" | "board";
}) {
  const isBoard = variant === "board";
  const photoLabel = isBoard ? "سبورة الفصل" : "صفحة الواجب";
  const [childIds, setChildIds] = useState<string[]>(defaultChildId ? [defaultChildId] : []);
  // Subjects are tagged with the library they were fetched for: another
  // library derives back to "not loaded" during render.
  const [subjectsState, setSubjectsState] = useState<{ key: string; list: SubjectOpt[] } | null>(null);
  const [subjectId, setSubjectId] = useState("");
  const [title, setTitle] = useState(isBoard ? "أسئلة مراجعة من سبورة النهارده" : "أسئلة من صورة الواجب");
  const [mode, setMode] = useState<"image" | "text">("image");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [text, setText] = useState("");
  const [count, setCount] = useState(8);
  const [proposals, setProposals] = useState<Proposal[] | null>(null);
  const [extracted, setExtracted] = useState("");
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const lib = useMemo(() => kids.find((c) => c.id === childIds[0])?.library_id || "", [kids, childIds]);
  const firstChild = childIds[0] || "";

  const subjects =
    firstChild && subjectsState && subjectsState.key === lib ? subjectsState.list : null;

  useEffect(() => {
    if (!firstChild) return;
    let alive = true;
    fetch(`/api/parent-quizzes/options?childId=${encodeURIComponent(firstChild)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { subjects: [] }))
      .then((j) => {
        if (!alive) return;
        const list = (j.subjects || []) as SubjectOpt[];
        setSubjectsState({ key: lib, list });
        setSubjectId((cur) => (list.some((s) => s.id === cur) ? cur : list[0]?.id || ""));
      })
      .catch(() => {
        if (alive) setSubjectsState({ key: lib, list: [] });
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib]);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const pickFile = (f: File | null) => {
    setFile(f);
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return f ? URL.createObjectURL(f) : "";
    });
  };

  const toggleChild = (id: string) =>
    setChildIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  const propose = async () => {
    setError("");
    if (!firstChild) return setError("اختر طفل واحد على الأقل");
    if (mode === "image" && !file) return setError(`ارفع صورة ${photoLabel} الأول`);
    if (mode === "text" && !text.trim()) return setError(isBoard ? "الصق نص السبورة الأول" : "الصق نص الواجب الأول");
    setBusy(true);
    const form = new FormData();
    form.set("child_id", firstChild);
    form.set("count", String(count));
    form.set("kind", variant);
    if (mode === "image" && file) form.set("file", file);
    if (mode === "text") form.set("text", text);
    const res = await fetch("/api/parent-quizzes/homework-photo", { method: "POST", body: form }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res || !res.ok) return setError(j.error || "تعذر اقتراح الأسئلة، حاول مرة أخرى");
    setProposals(
      (j.questions || []).map((q: Omit<Proposal, "approved">) => ({ ...q, approved: false }))
    );
    setExtracted(j.extracted_text || "");
    setSource(j.source || "");
  };

  const upd = (i: number, patch: Partial<Proposal>) =>
    setProposals((l) => (l ? l.map((q, idx) => (idx === i ? { ...q, ...patch } : q)) : l));
  const updOpt = (i: number, j: number, v: string) =>
    setProposals((l) =>
      l ? l.map((q, idx) => (idx === i ? { ...q, options: q.options.map((o, k) => (k === j ? v : o)) } : q)) : l
    );

  const approved = (proposals || []).filter((q) => q.approved);

  const approveAndSend = async () => {
    setError("");
    if (!subjectId) return setError("اختر المادة");
    if (!approved.length) return setError("اعتمد سؤال واحد على الأقل (علّم على «اعتماد» جنبه)");
    setBusy(true);
    const res = await fetch("/api/parent-quizzes/homework-photo/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: title.trim() || (isBoard ? "أسئلة مراجعة من سبورة النهارده" : "أسئلة من صورة الواجب"),
        ...(isBoard ? { due_date: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date()) } : {}),
        subject_id: subjectId,
        child_ids: childIds,
        questions: approved.map((q) => ({
          prompt: q.prompt,
          options: q.options,
          correct: q.correct,
          explanation: q.explanation,
          kind: q.kind,
          approved: true,
        })),
      }),
    }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res || !res.ok) return setError(j.error || "تعذر إرسال الأسئلة المعتمدة، حاول مرة أخرى");
    onCreated(`تم إرسال ${j.approved} سؤال معتمد إلى ${j.assigned} ${j.assigned === 1 ? "طفل" : "أطفال"} كاختبار عادي يحله من حسابه`);
  };

  return (
    <div className="space-y-5" data-testid="homework-photo">
      <section className="tactile-card rounded-3xl p-5 space-y-3">
        <h3 className="font-extrabold text-[#1F242B] inline-flex items-center gap-2">
          <Camera className="w-5 h-5 text-[#7A4FB5]" /> {isBoard ? "أسئلة من صورة السبورة" : "أسئلة من صورة الواجب"}
        </h3>
        <div className="rounded-2xl bg-[#9A6B16]/10 border border-[#9A6B16]/30 px-4 py-3 text-xs font-bold text-[#1F242B] leading-relaxed">
          إزاي بتشتغل وحدودها: الصورة بتتبعت لخدمة Google Gemini (الذكاء الاصطناعي المضبوط في التطبيق) عشان تقرا {isBoard ? "السبورة" : "الصفحة"} وتقترح أسئلة{isBoard ? " مراجعة لنفس اليوم" : ""}،
          والصورة نفسها <b>مش بتتحفظ على السيرفر</b>. الاقتراحات دي مسودة بس — <b>مفيش سؤال بيوصل للطفل غير بعد ما تراجعه وتعلّم عليه «اعتماد» بنفسك</b>.
          جودة الأسئلة بتعتمد على وضوح الصورة، وممكن الذكاء الاصطناعي يغلط في القراءة أو الإجابة، فمراجعتك ضرورية.
          بديل من غير أي خدمة خارجية: الصق نص {isBoard ? "السبورة" : "الواجب"} وهنطلع أسئلة بقواعد بسيطة محليًا (تعريفات، أو سؤال واختيارات مع علامة * على الصح، أو «صح أم خطأ: ...») — النص اللي مش بالصيغ دي مش هيطلع منه أسئلة.
        </div>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className={inputCls} data-testid="hw-title" aria-label="عنوان الاختبار" />
        <div className="flex flex-wrap gap-2">
          {kids.map((c) => {
            const on = childIds.includes(c.id);
            const blocked = Boolean(lib) && c.library_id !== lib;
            return (
              <button
                key={c.id}
                type="button"
                disabled={blocked}
                title={blocked ? "صف مختلف: اعمل اختبارًا منفصلًا" : ""}
                onClick={() => toggleChild(c.id)}
                data-testid={`hw-child-${c.id}`}
                className={`min-h-[44px] px-4 rounded-2xl border-2 text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-40 ${
                  on ? "border-[#7A4FB5] bg-[#7A4FB5]/10 text-[#7A4FB5]" : "border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B]"
                }`}
              >
                {on ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-[#8B8172]" />}
                <span>{c.avatar}</span>
                <span>{c.name}</span>
                <span className="text-[11px] opacity-70">{c.grade_level}</span>
              </button>
            );
          })}
        </div>
        {!firstChild ? (
          <p className="text-sm font-bold text-[#5C6370]">اختر طفلًا أولًا لعرض مواد صفه.</p>
        ) : subjects === null ? (
          <div className="h-12 rounded-2xl bg-[#F2EADB] animate-pulse" />
        ) : subjects.length === 0 ? (
          <p className="text-sm font-bold text-[#5C6370]">لا توجد مواد في مكتبة هذا الصف بعد.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {subjects.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSubjectId(s.id)}
                className={`min-h-[44px] px-4 rounded-2xl border-2 text-sm font-bold cursor-pointer ${
                  s.id === subjectId ? "border-[#7A4FB5] bg-[#7A4FB5]/10 text-[#7A4FB5]" : "border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B]"
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="tactile-card rounded-3xl p-5 space-y-3">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setMode("image")} data-testid="hw-mode-image" className={`min-h-[44px] px-4 rounded-2xl border-2 text-sm font-bold cursor-pointer ${mode === "image" ? "border-[#7A4FB5] bg-[#7A4FB5]/10 text-[#7A4FB5]" : "border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B]"}`}>
            {isBoard ? "صورة السبورة (Gemini)" : "صورة الواجب (Gemini)"}
          </button>
          <button type="button" onClick={() => setMode("text")} data-testid="hw-mode-text" className={`min-h-[44px] px-4 rounded-2xl border-2 text-sm font-bold cursor-pointer ${mode === "text" ? "border-[#7A4FB5] bg-[#7A4FB5]/10 text-[#7A4FB5]" : "border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B]"}`}>
            لصق نص (محلي، بدون خدمة خارجية)
          </button>
          <label className="inline-flex items-center gap-2 text-sm font-bold text-[#1F242B]">
            عدد الأسئلة
            <select value={count} onChange={(e) => setCount(Number(e.target.value))} className="px-3 py-2 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] font-bold" data-testid="hw-count">
              {[5, 8, 10, 15].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
        </div>

        {mode === "image" ? (
          <div className="space-y-3">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              data-testid="hw-file"
              onChange={(e) => pickFile(e.target.files?.[0] || null)}
            />
            <button type="button" onClick={() => fileRef.current?.click()} className="tactile-btn tactile-btn-soft min-h-[48px] px-5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer" data-testid="hw-pick">
              <ImagePlus className="w-4 h-4" /> {file ? "غيّر الصورة" : `صوّر أو اختر صورة ${photoLabel}`}
            </button>
            {preview && (
              // local object-URL preview only; the photo is not stored anywhere
              <img src={preview} alt={`معاينة صورة ${photoLabel}`} className="max-h-80 w-auto rounded-2xl border border-[#E4D9C8]" data-testid="hw-preview" />
            )}
            <p className="text-xs text-[#5C6370]">بالضغط على «اقترح أسئلة» الصورة هتتبعت لـ Google Gemini للقراءة فقط، ومش هتتحفظ على سيرفر رفيق.</p>
          </div>
        ) : (
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            maxLength={20000}
            placeholder={isBoard ? "الصق نص السبورة هنا. صيغ بتشتغل:\nالفاعل هو الاسم المرفوع الذي قام بالفعل.\nالمفعول به هو الاسم المنصوب الذي وقع عليه الفعل.\nأو: صح أم خطأ: الشمس تشرق من الشرق" : "الصق نص الواجب هنا. صيغ بتشتغل:\nالفاعل هو الاسم المرفوع الذي قام بالفعل.\nالمفعول به هو الاسم المنصوب الذي وقع عليه الفعل.\nأو: صح أم خطأ: الشمس تشرق من الشرق\nأو سؤال واختيارات تحته مع علامة * على الإجابة الصحيحة"}
            className={inputCls}
            data-testid="hw-text"
          />
        )}

        <button type="button" onClick={propose} disabled={busy} data-testid="hw-propose" className="tactile-btn tactile-btn-primary min-h-[48px] px-6 rounded-2xl text-sm font-bold disabled:opacity-50 cursor-pointer">
          {busy ? "جارٍ الاقتراح..." : "اقترح أسئلة للمراجعة"}
        </button>
      </section>

      {proposals && (
        <section className="tactile-card rounded-3xl p-5 space-y-3" data-testid="hw-review">
          <h3 className="font-extrabold text-[#1F242B]">
            راجع واعتمد ({approved.length} معتمد من {proposals.length})
          </h3>
          <p className="text-xs font-bold text-[#5C6370]">
            عدّل أي سؤال أو إجابة، وعلّم «اعتماد» على اللي عايز تبعته بس. اللي مش معتمد مش هيوصل للطفل.
            {source === "text" ? " الأسئلة دي طالعة بقواعد محلية بسيطة من النص اللي لصقته." : " الأسئلة دي اقتراحات Gemini من الصورة — راجع الإجابات كويس."}
          </p>
          {extracted && (
            <details className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] px-4 py-3">
              <summary className="text-xs font-extrabold text-[#5C6370] cursor-pointer">النص اللي اتقرا من {source === "text" ? "اللصق" : "الصورة"}</summary>
              <p className="text-sm font-bold text-[#1F242B] whitespace-pre-wrap mt-2">{extracted}</p>
            </details>
          )}
          {proposals.map((q, i) => (
            <div key={i} className={`p-4 rounded-2xl border space-y-2 ${q.approved ? "bg-[#146B5E]/5 border-[#146B5E]/40" : "bg-[#FAF6EE] border-[#E4D9C8]"}`} data-testid={`hw-q-${i}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#5C6370]">سؤال {i + 1} • {q.kind === "true_false" ? "صح وخطأ" : "اختيار من متعدد"}</span>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#146B5E] cursor-pointer">
                    <input type="checkbox" checked={q.approved} onChange={(e) => upd(i, { approved: e.target.checked })} className="w-5 h-5 accent-[#146B5E]" data-testid={`hw-approve-${i}`} />
                    اعتماد
                  </label>
                  <button type="button" onClick={() => setProposals((l) => (l ? l.filter((_, idx) => idx !== i) : l))} aria-label="رفض وحذف السؤال" className="text-[#C93B3B] cursor-pointer" data-testid={`hw-reject-${i}`}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <textarea value={q.prompt} onChange={(e) => upd(i, { prompt: e.target.value })} rows={2} maxLength={300} className={inputCls} aria-label={`نص السؤال ${i + 1}`} />
              <div className="space-y-1.5">
                {q.options.map((o, j) => (
                  <label key={j} className="flex items-center gap-2">
                    <input type="radio" name={`hw-correct-${i}`} checked={q.correct === j} onChange={() => upd(i, { correct: j })} className="w-4 h-4 accent-[#146B5E] shrink-0" aria-label={`الإجابة الصحيحة ${j + 1}`} />
                    <input value={o} onChange={(e) => updOpt(i, j, e.target.value)} maxLength={160} className={inputCls} aria-label={`الاختيار ${j + 1}`} />
                  </label>
                ))}
              </div>
              <input value={q.explanation} onChange={(e) => upd(i, { explanation: e.target.value })} maxLength={400} placeholder="شرح الإجابة (اختياري)" className={inputCls} />
            </div>
          ))}
          {proposals.length === 0 && <p className="text-sm font-bold text-[#5C6370]">رفضت كل الأسئلة. اقترح من جديد أو الغي.</p>}
        </section>
      )}

      <div className="tactile-card rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm font-bold text-[#1F242B]">
          {proposals ? `${approved.length} سؤال معتمد جاهز للإرسال` : "لسه مفيش اقتراحات"}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="tactile-btn tactile-btn-soft min-h-[44px] px-5 rounded-2xl text-sm font-bold cursor-pointer">إلغاء</button>
          <button type="button" onClick={approveAndSend} disabled={busy || !approved.length} data-testid="hw-send" className="tactile-btn tactile-btn-primary min-h-[44px] px-6 rounded-2xl text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer">
            <Send className="w-4 h-4" /> {busy ? "جارٍ الإرسال..." : "اعتمد وأرسل للطفل"}
          </button>
        </div>
      </div>
      {error && <p role="alert" className="text-sm font-bold text-[#C93B3B]">{error}</p>}
    </div>
  );
}
