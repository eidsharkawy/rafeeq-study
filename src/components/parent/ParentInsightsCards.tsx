"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BookX, Gift, Map as MapIcon, Plus, Trash2 } from "lucide-react";
import { ChildAvatarBadge } from "../ChildAvatarBadge";
import { MASTERY_BAND_LABEL, type MasteryBand } from "@/lib/eight-ideas-core";

interface UnitView {
  id: string;
  name: string;
  attempted: number;
  pct: number | null;
  band: MasteryBand;
  openMistakes: number;
}
interface SubjectView extends UnitView {
  subject_type: string;
  units: UnitView[];
}
interface RewardView {
  id: string;
  title: string;
  kind: "stars" | "study_days";
  target: number;
  done: number;
  pct: number;
  achieved: boolean;
  status: string;
}
interface ChildInsights {
  id: string;
  name: string;
  avatar: string;
  inactivity: { missedStudyDays: number; alert: boolean; lastActiveDay: string | null };
  weakness: { subjects: SubjectView[] };
  rewards: RewardView[];
  mistakesOpen: number;
  focus: { todayCount: number; totalCount: number; totalMinutes: number };
}

const BAND_STYLE: Record<MasteryBand, string> = {
  weak: "bg-[#C93B3B]/12 border-[#C93B3B]/40 text-[#A12F2F]",
  medium: "bg-[#E6A817]/15 border-[#E6A817]/50 text-[#8A5A00]",
  strong: "bg-[#146B5E]/12 border-[#146B5E]/40 text-[#0E4E44]",
  none: "bg-[#F2EADB] border-[#E4D9C8] text-[#5C6370]",
};
const BAND_DOT: Record<MasteryBand, string> = {
  weak: "bg-[#C93B3B]",
  medium: "bg-[#E6A817]",
  strong: "bg-[#146B5E]",
  none: "bg-[#B5A996]",
};

async function fetchInsights(): Promise<ChildInsights[]> {
  const res = await fetch("/api/parent/insights", { cache: "no-store" }).catch(() => null);
  if (res?.ok) {
    const j = await res.json();
    return (j.children || []) as ChildInsights[];
  }
  return [];
}

function useInsights() {
  const [children, setChildren] = useState<ChildInsights[] | null>(null);
  const load = useCallback(async () => {
    setChildren(await fetchInsights());
  }, []);
  useEffect(() => {
    let alive = true;
    fetchInsights().then((list) => {
      if (alive) setChildren(list);
    });
    return () => {
      alive = false;
    };
  }, []);
  return { children, load, setChildren };
}

/** تنبيه الغياب أعلى لوحة ولي الأمر — يظهر بس لو عدى يومين دراسة من غير نشاط. */
export function InactivityBanner() {
  const { children } = useInsights();
  const alerts = (children || []).filter((c) => c.inactivity.alert);
  if (alerts.length === 0) return null;
  return (
    <div
      role="alert"
      data-testid="inactivity-alert"
      className="rounded-3xl bg-[#FFF1D6] border border-[#E38B1F]/50 p-4 space-y-1.5"
    >
      {alerts.map((c) => (
        <p key={c.id} className="font-extrabold text-[#8A4B00] text-sm inline-flex flex-wrap items-center gap-2">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <ChildAvatarBadge avatar={c.avatar} size="xs" />
          <span>
            {c.name} ما ذاكرش من {c.inactivity.missedStudyDays} أيام دراسة
            {c.inactivity.lastActiveDay ? ` (آخر نشاط ${c.inactivity.lastActiveDay})` : ""} — الجمعة مش محسوبة.
          </span>
        </p>
      ))}
    </div>
  );
}

/** خريطة الضعف + مكافآت الهدايا لكل طفل (تبويب الأسبوعي). */
export function ParentInsightsCards() {
  const { children, load, setChildren } = useInsights();
  const [forms, setForms] = useState<Record<string, { title: string; kind: string; target: string }>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!children) return <div className="h-48 rounded-3xl bg-[#F2EADB] animate-pulse" />;
  if (children.length === 0) return null;

  const post = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/parent/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "حصلت مشكلة");
      if (j.children) setChildren(j.children);
      else await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "حصلت مشكلة");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8" data-testid="parent-insights">
      {error && (
        <div role="alert" className="rounded-xl bg-[#F8E9E8] border border-[#B42318]/30 p-3 text-sm font-bold text-[#B42318]">
          {error}
        </div>
      )}
      {children.map((child) => {
        const form = forms[child.id] || { title: "", kind: "stars", target: "50" };
        const weakest = child.weakness.subjects.filter((s) => s.band === "weak" || s.band === "medium");
        return (
          <section key={child.id} className="space-y-4">
            <h2 className="text-lg font-extrabold text-[#1F242B]">
              {child.avatar} {child.name}
              {child.inactivity.alert && (
                <span className="ms-2 px-2 py-0.5 rounded-full bg-[#C44A20] text-white text-[11px] font-extrabold align-middle">
                  ما ذاكرش من {child.inactivity.missedStudyDays} أيام دراسة
                </span>
              )}
            </h2>

            {/* خريطة الضعف */}
            <div className="tactile-card rounded-3xl p-4 sm:p-5 space-y-3">
              <h3 className="font-extrabold text-[#1F242B] inline-flex items-center gap-2">
                <MapIcon className="w-5 h-5 text-[#2457A7]" /> خريطة الضعف
              </h3>
              <p className="text-xs font-bold text-[#5C6370]">
                كل مادة ووحدة بلون حسب إتقانه في الأسئلة اللي جاوبها: أحمر محتاج شغل، أصفر في الطريق، أخضر كويس، رمادي لسه ما بدأش.
                {child.mistakesOpen > 0 && ` عنده ${child.mistakesOpen} سؤال في دفتر الأخطاء.`}
                {child.focus.totalCount > 0 &&
                  ` جلسات التركيز المكتملة: ${child.focus.totalCount} (${child.focus.totalMinutes} دقيقة).`}
              </p>
              {weakest.length > 0 && (
                <p className="text-sm font-extrabold text-[#A12F2F]">
                  أضعف النقاط دلوقتي: {weakest.slice(0, 3).map((s) => `${s.name}${s.pct !== null ? ` (${s.pct}%)` : ""}`).join("، ")}
                </p>
              )}
              {child.weakness.subjects.length === 0 ? (
                <p className="text-sm font-bold text-[#5C6370]">مفيش مواد لسه.</p>
              ) : (
                <div className="space-y-3">
                  {child.weakness.subjects.map((subject) => (
                    <div key={subject.id} className="space-y-2">
                      <div className={`rounded-2xl border px-3.5 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 ${BAND_STYLE[subject.band]}`}>
                        <span className={`w-3 h-3 rounded-full shrink-0 ${BAND_DOT[subject.band]}`} aria-hidden="true" />
                        <span className="font-extrabold">{subject.name}</span>
                        <span className="text-xs font-extrabold">
                          {MASTERY_BAND_LABEL[subject.band]}
                          {subject.pct !== null ? ` — ${subject.pct}%` : ""}
                          {subject.attempted > 0 ? ` (${subject.attempted} سؤال)` : ""}
                          {subject.openMistakes > 0 ? ` · ${subject.openMistakes} في دفتر الأخطاء` : ""}
                        </span>
                        <span className="ms-auto flex gap-2 text-xs font-extrabold">
                          <Link href={`/folder/${subject.id}`} className="underline">
                            افتح المادة
                          </Link>
                          {subject.openMistakes > 0 && (
                            <Link href="/mistakes" className="underline inline-flex items-center gap-1">
                              <BookX className="w-3.5 h-3.5" /> دفتر الأخطاء
                            </Link>
                          )}
                          <Link href="/focus-review" className="underline">
                            مراجعة مركزة
                          </Link>
                        </span>
                      </div>
                      {subject.units.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 ps-2">
                          {subject.units.map((unit) => (
                            <Link
                              key={unit.id}
                              href={`/folder/${unit.id}`}
                              title={`${unit.name}: ${MASTERY_BAND_LABEL[unit.band]}${unit.pct !== null ? ` ${unit.pct}%` : ""}`}
                              className={`px-2.5 py-1.5 rounded-full border text-[11px] font-extrabold inline-flex items-center gap-1.5 ${BAND_STYLE[unit.band]}`}
                            >
                              <span className={`w-2 h-2 rounded-full ${BAND_DOT[unit.band]}`} aria-hidden="true" />
                              {unit.name}
                              {unit.pct !== null ? ` ${unit.pct}%` : ""}
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* مكافآت الهدايا */}
            <div className="tactile-card rounded-3xl p-4 sm:p-5 space-y-3">
              <h3 className="font-extrabold text-[#1F242B] inline-flex items-center gap-2">
                <Gift className="w-5 h-5 text-[#9A6B16]" /> هدية مقابل إنجاز
              </h3>
              {child.rewards.length === 0 && (
                <p className="text-xs font-bold text-[#5C6370]">
                  حدد هدية مقابل عدد نجوم يجمعها أو أيام التزام بالمذاكرة، و{child.name} هيشوف تقدمه نحوها في مذاكرتي.
                </p>
              )}
              {child.rewards.map((r) => (
                <div key={r.id} className="rounded-2xl border border-[#E4D9C8] bg-[#FAF6EE] p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-[#1F242B]">{r.title}</span>
                    <span className="text-xs font-extrabold text-[#5C6370]">
                      {r.kind === "stars" ? `${r.done}/${r.target} نجمة` : `${r.done}/${r.target} يوم التزام`} ({r.pct}%)
                    </span>
                    {r.status === "delivered" ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#146B5E] text-white text-[11px] font-extrabold">اتسلّمت ✅</span>
                    ) : r.achieved ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#E6A817] text-[#1F242B] text-[11px] font-extrabold">اتحققت 🎉 مستنية التسليم</span>
                    ) : null}
                    <span className="ms-auto flex gap-2">
                      {r.status !== "delivered" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => post({ action: "delivered", rewardId: r.id })}
                          className="px-3 py-1.5 rounded-xl bg-[#146B5E] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 min-h-[36px]"
                        >
                          علّمها كمُسلّمة
                        </button>
                      )}
                      {r.status !== "delivered" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => post({ action: "cancelled", rewardId: r.id })}
                          aria-label={`إلغاء هدية ${r.title}`}
                          className="px-2.5 py-1.5 rounded-xl border border-[#E4D9C8] text-[#C93B3B] text-xs font-extrabold cursor-pointer disabled:opacity-50 min-h-[36px]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[#F2EADB] overflow-hidden border border-[#E4D9C8]">
                    <div className="h-full rounded-full bg-[#E6A817]" style={{ width: `${r.pct}%` }} />
                  </div>
                </div>
              ))}
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void post({
                    action: "create",
                    childId: child.id,
                    title: form.title,
                    kind: form.kind,
                    target: Number(form.target),
                  }).then(() =>
                    setForms((f) => ({ ...f, [child.id]: { title: "", kind: "stars", target: "50" } }))
                  );
                }}
              >
                <label className="flex-1 min-w-[160px] space-y-1">
                  <span className="block text-xs font-extrabold text-[#5C6370]">الهدية</span>
                  <input
                    value={form.title}
                    onChange={(e) => setForms((f) => ({ ...f, [child.id]: { ...form, title: e.target.value } }))}
                    placeholder="مثال: خروجة آيس كريم"
                    className="w-full p-2.5 rounded-xl bg-[#FFFDF9] border-2 border-[#E4D9C8] focus:border-[#2457A7] outline-none font-bold text-[#1F242B]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-xs font-extrabold text-[#5C6370]">مقابل</span>
                  <select
                    value={form.kind}
                    onChange={(e) => setForms((f) => ({ ...f, [child.id]: { ...form, kind: e.target.value } }))}
                    className="p-2.5 rounded-xl bg-[#FFFDF9] border-2 border-[#E4D9C8] font-bold text-[#1F242B] min-h-[48px]"
                  >
                    <option value="stars">نجوم</option>
                    <option value="study_days">أيام التزام</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="block text-xs font-extrabold text-[#5C6370]">العدد</span>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={form.target}
                    onChange={(e) => setForms((f) => ({ ...f, [child.id]: { ...form, target: e.target.value } }))}
                    className="w-24 p-2.5 rounded-xl bg-[#FFFDF9] border-2 border-[#E4D9C8] focus:border-[#2457A7] outline-none font-bold text-[#1F242B]"
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy || !form.title.trim()}
                  className="tactile-btn tactile-btn-primary min-h-[48px] px-4 rounded-xl font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" /> ضيف الهدية
                </button>
              </form>
            </div>
          </section>
        );
      })}
    </div>
  );
}
