"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ChevronDown, Loader2, NotebookPen, Trash2 } from "lucide-react";
import { useApp } from "../AppProvider";
import { RetryCard } from "../RetryCard";
import {
  formatRiyadhDate,
  isLatin,
  MODE_LABELS,
  SUBJECT_LABELS,
  type HwListItem,
  type HwSession,
} from "@/lib/homework-client";

const VERDICT: Record<string, string> = { correct: "✅ صح", partial: "🟡 قرب", wrong: "🔁 غلط" };

function Txt({ text }: { text: string }) {
  const ltr = isLatin(text);
  return (
    <span dir={ltr ? "ltr" : "rtl"} className={`whitespace-pre-wrap ${ltr ? "font-english" : ""}`}>
      {text}
    </span>
  );
}

export function HomeworkTab() {
  const { activeChild } = useApp();
  const [list, setList] = useState<HwListItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string>("");
  const [detail, setDetail] = useState<HwSession | null>(null);
  const [deleting, setDeleting] = useState("");

  const query = activeChild?.id ? `?childId=${encodeURIComponent(activeChild.id)}` : "";

  const load = useCallback(() => {
    setFailed(false);
    setList(null);
    fetch(`/api/homework${query}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => setList(j.sessions || []))
      .catch(() => setFailed(true));
  }, [query]);

  useEffect(() => {
    load();
    setOpen("");
  }, [load]);

  const toggle = async (id: string) => {
    if (open === id) {
      setOpen("");
      return;
    }
    setOpen(id);
    setDetail(null);
    const sep = query ? "&" : "?";
    const r = await fetch(`/api/homework/${id}${query}${sep}full=1`, { cache: "no-store" }).catch(() => null);
    if (r?.ok) setDetail((await r.json()).session);
  };

  const remove = async (id: string) => {
    if (!window.confirm("تحذف الواجب ده وصوره؟")) return;
    setDeleting(id);
    const r = await fetch(`/api/homework/${id}${query}`, { method: "DELETE" }).catch(() => null);
    setDeleting("");
    if (r?.ok) {
      setList((l) => (l || []).filter((s) => s.id !== id));
      if (open === id) setOpen("");
    }
  };

  if (failed) return <RetryCard title="الواجبات" onRetry={load} />;
  if (!list) return <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;

  const done = list.filter((s) => s.status === "done" && s.score !== null);
  const avg = done.length ? Math.round(done.reduce((a, s) => a + (s.score || 0), 0) / done.length) : null;
  const hints = list.reduce((a, s) => a + s.hints_used, 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "واجبات", value: list.length },
          { label: "متوسط الدرجة", value: avg === null ? "—" : `${avg}%` },
          { label: "تلميحات", value: hints },
        ].map((c) => (
          <div key={c.label} className="tactile-card rounded-2xl p-4 text-center">
            <div className="text-2xl font-extrabold text-[#1F242B]">{c.value}</div>
            <div className="text-xs font-bold text-[#5C6370]">{c.label}</div>
          </div>
        ))}
      </div>

      {list.length === 0 ? (
        <div className="tactile-card rounded-3xl p-8 text-center space-y-2">
          <NotebookPen className="w-10 h-10 text-[#C44A20] mx-auto" />
          <div className="font-extrabold text-[#1F242B]">لسه {activeChild?.name || "الطفل"} ما رفعش واجبات</div>
          <p className="text-sm text-[#5C6370]">من صفحة الطفل: «حل الواجب» ← صوّر الصفحة.</p>
        </div>
      ) : (
        <div className="tactile-card rounded-3xl overflow-hidden">
          <div className="hidden md:grid grid-cols-[1.4fr_2fr_1fr_0.8fr_0.8fr_0.8fr_auto] gap-3 px-5 py-3 bg-[#F2EADB] text-xs font-extrabold text-[#5C6370]">
            <span>التاريخ</span>
            <span>الواجب</span>
            <span>الطريقة</span>
            <span>تلميحات</span>
            <span>حلول اتشافت</span>
            <span>الدرجة</span>
            <span className="w-11" />
          </div>
          <ul className="divide-y divide-[#E4D9C8]">
            {list.map((s) => (
              <li key={s.id}>
                <div className="flex md:grid md:grid-cols-[1.4fr_2fr_1fr_0.8fr_0.8fr_0.8fr_auto] gap-3 items-center px-4 md:px-5 py-3">
                  <span className="hidden md:block text-sm text-[#5C6370]">{formatRiyadhDate(s.created_at)}</span>
                  <button
                    type="button"
                    onClick={() => toggle(s.id)}
                    aria-expanded={open === s.id}
                    className="flex-1 min-w-0 min-h-[44px] text-right cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 font-bold text-[#1F242B]">
                      <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${open === s.id ? "rotate-180" : ""}`} />
                      <span className="truncate">{s.title || "واجب"}</span>
                    </span>
                    <span className="block text-[11px] font-bold text-[#5C6370] pr-5">
                      {SUBJECT_LABELS[s.subject] || "واجب"} • {s.questions_count} سؤال
                      <span className="md:hidden">
                        {" "}• {formatRiyadhDate(s.created_at)} • {s.mode ? MODE_LABELS[s.mode] : "لسه ما بدأش"} • تلميحات {s.hints_used} • حلول {s.solutions_shown}
                      </span>
                    </span>
                  </button>
                  <span className="hidden md:block text-sm">
                    {s.mode ? MODE_LABELS[s.mode] : s.status === "new" ? "لسه ما اتقراش" : "لسه ما اختارش"}
                  </span>
                  <span className="hidden md:block text-sm">{s.hints_used}</span>
                  <span className="hidden md:block text-sm">{s.solutions_shown}</span>
                  <span className="shrink-0">
                    {s.status === "done" && s.score !== null ? (
                      <span className="px-2.5 py-1 rounded-lg bg-[#146B5E]/10 text-[#146B5E] text-sm font-extrabold whitespace-nowrap">
                        {s.score}% <span className="text-xs">({s.correct}/{s.total})</span>
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg bg-[#F2EADB] text-[#5C6370] text-xs font-bold whitespace-nowrap">لسه ما خلصش</span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => remove(s.id)}
                    disabled={deleting === s.id}
                    aria-label="حذف الواجب"
                    className="shrink-0 w-11 h-11 rounded-xl flex items-center justify-center text-[#C93B3B] hover:bg-[#C93B3B]/10 cursor-pointer"
                  >
                    {deleting === s.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  </button>
                </div>

                {open === s.id && (
                  <div className="px-4 md:px-5 pb-5 bg-[#FAF6EE]">
                    {!detail ? (
                      <div className="h-24 rounded-2xl bg-[#F2EADB] animate-pulse" />
                    ) : (
                      <div className="space-y-3 pt-3">
                        <div className="flex gap-2 overflow-x-auto">
                          {detail.images.map((img) => (
                            <a key={img.index} href={`/api/homework/${detail.id}/image?i=${img.index}${query.replace("?", "&")}`} target="_blank" rel="noreferrer" className="shrink-0 w-16 h-20 rounded-xl overflow-hidden border border-[#E4D9C8]">
                              <img src={`/api/homework/${detail.id}/image?i=${img.index}${query.replace("?", "&")}`} alt={img.kind === "page" ? "صفحة الواجب" : "ورقة الإجابات"} className="w-full h-full object-cover" />
                            </a>
                          ))}
                        </div>
                        {detail.result?.summary && <p className="text-sm text-[#1F242B] font-bold">{detail.result.summary}</p>}
                        <ol className="space-y-2">
                          {detail.questions.map((q) => {
                            const item = detail.result?.items.find((it) => it.index === q.index);
                            const ans = detail.answers[String(q.index)];
                            return (
                              <li key={q.index} className="rounded-2xl bg-[#FFFDF9] border border-[#E4D9C8] p-3 text-sm space-y-1">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="font-bold text-[#1F242B]">
                                    {q.index + 1}. <Txt text={q.text} />
                                  </div>
                                  {item && <span className="shrink-0 text-xs font-extrabold">{VERDICT[item.verdict]}</span>}
                                </div>
                                {ans && (
                                  <div className="text-[#2457A7]">
                                    إجابته: <Txt text={ans} />
                                  </div>
                                )}
                                {q.solution && (
                                  <div className="text-[#146B5E]">
                                    الإجابة الصح: <Txt text={q.solution.final_answer} />
                                  </div>
                                )}
                                <div className="text-xs text-[#5C6370] flex flex-wrap gap-x-3">
                                  {q.thread.length > 0 && <span>رسائل مع رفيق: {q.thread.length}</span>}
                                  {q.revealed && <span>شاف الحل</span>}
                                  {q.solved && <span>حلّه مع رفيق</span>}
                                  {item?.feedback && <span>ملاحظة رفيق: {item.feedback}</span>}
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
