"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Award, Ban, Building2, CheckCircle2, Copy, Link2, Plus, RefreshCw, Trophy, Users } from "lucide-react";

/**
 * Teacher-classes phase 3: the school entity. Create a school (become its
 * coordinator, get a cancellable/rotatable school code) or join one with
 * its code; link the selected class to a school; school honor board (full,
 * first name + avatar + class name + points) and aggregate class
 * comparisons for every teacher in the school. The coordinator also sees
 * the school's teachers/classes as aggregates only — never another
 * teacher's individual students. Same palette/cards as phases 1-2.
 */

export interface SchoolRow {
  id: string;
  name: string;
  role: "coordinator" | "teacher";
  join_code: string | null;
  code_active: boolean | null;
  teachers_count: number;
  classes_count: number;
}
interface ComparisonRow {
  class_id: string;
  class_name: string;
  subject: string;
  grade_level: string;
  teacher_name: string;
  students_count: number;
  average_pct: number | null;
  average_points: number;
  is_mine: boolean;
}
interface SchoolOverview {
  school: SchoolRow;
  honor: Array<{ rank: number; first_name: string; avatar: string; class_name: string; class_points: number }>;
  comparisons: ComparisonRow[];
  teachers: Array<{ name: string; role: string; classes_count: number; students_count: number }> | null;
  classes: ComparisonRow[] | null;
}

const inputCls =
  "w-full px-4 py-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold text-[#1F242B] outline-none focus:border-[#2457A7]";
const labelCls = "block text-xs font-extrabold text-[#1F242B] mb-1.5";

export function Phase3Sections({
  schools,
  selectedClass,
  busy,
  act,
  refreshKey,
}: {
  schools: SchoolRow[];
  selectedClass: { id: string; name: string; school_id: string | null; school_name: string | null } | null;
  busy: string;
  act: (key: string, fn: () => Promise<Response>, okMsg?: string) => Promise<unknown>;
  refreshKey: string;
}) {
  const [schoolName, setSchoolName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [linkSchoolId, setLinkSchoolId] = useState("");
  const [viewSchoolId, setViewSchoolId] = useState("");
  const [overview, setOverview] = useState<SchoolOverview | null>(null);

  const effectiveViewId =
    viewSchoolId && schools.some((s) => s.id === viewSchoolId)
      ? viewSchoolId
      : selectedClass?.school_id && schools.some((s) => s.id === selectedClass.school_id)
        ? selectedClass.school_id
        : schools[0]?.id || "";

  const loadOverview = useCallback(async () => {
    if (!effectiveViewId) {
      setOverview(null);
      return;
    }
    try {
      const res = await fetch(`/api/teacher/school?school_id=${encodeURIComponent(effectiveViewId)}`, {
        cache: "no-store",
      });
      setOverview(res.ok ? ((await res.json()) as SchoolOverview) : null);
    } catch {
      setOverview(null);
    }
  }, [effectiveViewId, refreshKey]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const post = (body: Record<string, unknown>) =>
    fetch("/api/teacher/school", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const patch = (body: Record<string, unknown>) =>
    fetch("/api/teacher/school", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  return (
    <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-4">
      <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
        <Building2 className="w-5 h-5 text-[#146B5E]" /> المدرسة 🏫
      </h2>
      <p className="text-xs font-bold text-[#5C6370]">
        المدرسة بتجمع فصول مدرسين مختلفين: لوحة شرف للمدرسة كلها ومقارنات مجمعة بين الفصول. منسق المدرسة
        بيشوف مدرسين وفصول المدرسة بأرقام مجمعة بس، من غير بيانات طلاب فردية من فصول غيره.
      </p>

      {schools.length > 0 && (
        <div className="space-y-2.5">
          {schools.map((s) => (
            <div key={s.id} className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-4 space-y-3 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-extrabold text-[#1F242B] break-words">{s.name}</div>
                  <div className="text-xs font-bold text-[#5C6370]">
                    {s.role === "coordinator" ? "أنت منسق المدرسة" : "مدرس في المدرسة"} • {s.teachers_count} مدرس •{" "}
                    {s.classes_count} فصل
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewSchoolId(s.id)}
                  aria-pressed={effectiveViewId === s.id}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px] shrink-0 ${
                    effectiveViewId === s.id
                      ? "bg-[#146B5E] text-[#FFFDF9]"
                      : "bg-[#FFFDF9] border border-[#E4D9C8] text-[#1F242B]"
                  }`}
                >
                  لوحة شرف المدرسة
                </button>
              </div>
              {s.role === "coordinator" && s.join_code && (
                <div className="flex flex-wrap items-center gap-3">
                  <div className="rounded-2xl bg-[#FFFDF9] border border-dashed border-[#146B5E]/50 px-4 py-2.5 text-center">
                    <div className="text-[11px] font-extrabold text-[#5C6370]">كود انضمام المدرسين للمدرسة</div>
                    <div className="text-2xl font-extrabold tracking-[0.2em] text-[#146B5E]" dir="ltr">
                      {s.join_code}
                    </div>
                    <div className={`text-[11px] font-extrabold ${s.code_active ? "text-[#146B5E]" : "text-[#C93B3B]"}`}>
                      {s.code_active ? "الكود شغال" : "الكود ملغي"}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => navigator.clipboard?.writeText(s.join_code || "").catch(() => {})}
                      className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px]"
                    >
                      <Copy className="w-3.5 h-3.5" /> نسخ
                    </button>
                    {s.code_active ? (
                      <button
                        type="button"
                        disabled={busy === `school-code-${s.id}`}
                        onClick={() =>
                          act(`school-code-${s.id}`, () => patch({ action: "deactivate", school_id: s.id }), "اتلغى كود المدرسة")
                        }
                        className="px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px] bg-[#C93B3B]/10 text-[#C93B3B] disabled:opacity-50"
                      >
                        <Ban className="w-3.5 h-3.5" /> إلغاء الكود
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy === `school-code-${s.id}`}
                        onClick={() =>
                          act(`school-code-${s.id}`, () => patch({ action: "activate", school_id: s.id }), "كود المدرسة اشتغل تاني")
                        }
                        className="px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px] bg-[#146B5E] text-[#FFFDF9] disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> تشغيل الكود
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy === `school-code-${s.id}`}
                      onClick={() =>
                        act(`school-code-${s.id}`, () => patch({ action: "rotate", school_id: s.id }), "اتعمل كود مدرسة جديد والقديم بطل يشتغل")
                      }
                      className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px] disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> كود جديد
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {selectedClass && schools.length > 0 && (
        <div className="rounded-2xl border border-dashed border-[#146B5E]/40 p-4 space-y-3">
          <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[#146B5E]" /> ربط الفصل المختار بالمدرسة
          </h3>
          <p className="text-xs font-bold text-[#5C6370]">
            فصل «{selectedClass.name}»{" "}
            {selectedClass.school_name ? `مرتبط بـ«${selectedClass.school_name}»` : "مش مرتبط بأي مدرسة لسه"}.
          </p>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="اختر المدرسة لربط الفصل"
              className={`${inputCls} flex-1 min-w-[180px]`}
              value={linkSchoolId}
              onChange={(e) => setLinkSchoolId(e.target.value)}
            >
              <option value="">اختر مدرسة…</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy === "link-class" || !linkSchoolId}
              onClick={() =>
                act(
                  "link-class",
                  () => patch({ action: "link_class", class_id: selectedClass.id, school_id: linkSchoolId }),
                  "اتربط الفصل بالمدرسة 🎉"
                )
              }
              className="tactile-btn tactile-btn-primary px-4 py-3 rounded-2xl text-sm font-extrabold cursor-pointer disabled:opacity-50 min-h-[48px]"
            >
              ربط الفصل
            </button>
            {selectedClass.school_id && (
              <button
                type="button"
                disabled={busy === "link-class"}
                onClick={() =>
                  act(
                    "link-class",
                    () => patch({ action: "link_class", class_id: selectedClass.id, school_id: null }),
                    "اتفك ربط الفصل بالمدرسة"
                  )
                }
                className="px-4 py-3 rounded-2xl text-sm font-extrabold cursor-pointer min-h-[48px] bg-[#C93B3B]/10 text-[#C93B3B] disabled:opacity-50"
              >
                فك الربط
              </button>
            )}
          </div>
        </div>
      )}

      {overview && (
        <div className="space-y-4">
          <div className="space-y-2">
            <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
              <Trophy className="w-5 h-5 text-[#E6A817]" /> لوحة شرف «{overview.school.name}» 🏆
            </h3>
            {overview.honor.length === 0 ? (
              <p className="text-sm font-bold text-[#5C6370]">
                لسه مفيش طلاب معتمدين في فصول المدرسة. اربط فصلك بالمدرسة ووافق على طلبات طلابك.
              </p>
            ) : (
              <ol className="space-y-2">
                {overview.honor.map((h) => (
                  <li
                    key={h.rank}
                    className="flex items-center gap-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] px-4 py-2.5 min-w-0"
                  >
                    <span className="font-extrabold text-[#9A6B16] w-8 text-center shrink-0">
                      {h.rank === 1 ? "🥇" : h.rank === 2 ? "🥈" : h.rank === 3 ? "🥉" : h.rank}
                    </span>
                    <span className="text-2xl shrink-0" aria-hidden="true">{h.avatar}</span>
                    <span className="font-extrabold text-[#1F242B] truncate">{h.first_name}</span>
                    <span className="text-xs font-bold text-[#5C6370] truncate">{h.class_name}</span>
                    <span className="ms-auto text-sm font-extrabold text-[#5C6370] shrink-0">⭐ {h.class_points}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
              <Award className="w-5 h-5 text-[#2457A7]" /> مقارنة فصول المدرسة (أرقام مجمعة)
            </h3>
            {overview.comparisons.length === 0 ? (
              <p className="text-sm font-bold text-[#5C6370]">لسه مفيش فصول مرتبطة بالمدرسة.</p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {overview.comparisons.map((c) => (
                  <div
                    key={c.class_id}
                    className={`rounded-2xl border p-4 space-y-2 min-w-0 ${
                      c.is_mine ? "bg-[#146B5E]/8 border-[#146B5E]/35" : "bg-[#FAF6EE] border-[#E4D9C8]"
                    }`}
                  >
                    <div className="font-extrabold text-[#1F242B] break-words">
                      {c.class_name}
                      {c.is_mine && <span className="text-[#146B5E] text-xs"> (فصلك)</span>}
                    </div>
                    <div className="text-xs font-bold text-[#5C6370] break-words">
                      {c.subject} • {c.grade_level} • {c.teacher_name}
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center text-xs font-extrabold text-[#1F242B]">
                      <div className="rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] p-2">
                        {c.students_count}
                        <div className="text-[10px] text-[#5C6370]">طالب</div>
                      </div>
                      <div className="rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] p-2">
                        {c.average_pct === null ? "—" : `${c.average_pct}%`}
                        <div className="text-[10px] text-[#5C6370]">متوسط الدرجات</div>
                      </div>
                      <div className="rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] p-2">
                        ⭐ {c.average_points}
                        <div className="text-[10px] text-[#5C6370]">متوسط النقاط</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {overview.teachers && (
            <div className="space-y-2">
              <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
                <Users className="w-5 h-5 text-[#7A4FB5]" /> مدرسو المدرسة (للمنسق — أرقام مجمعة)
              </h3>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {overview.teachers.map((t, i) => (
                  <div key={`${t.name}-${i}`} className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-4 min-w-0">
                    <div className="font-extrabold text-[#1F242B] break-words">
                      {t.name}
                      {t.role === "coordinator" && <span className="text-[#146B5E] text-xs"> (المنسق)</span>}
                    </div>
                    <div className="text-xs font-bold text-[#5C6370]">
                      {t.classes_count} فصل في المدرسة • {t.students_count} طالب معتمد
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-2xl border border-dashed border-[#146B5E]/40 p-4 space-y-3 min-w-0">
          <h3 className="font-extrabold text-[#1F242B]">اعمل مدرسة جديدة</h3>
          <p className="text-xs font-bold text-[#5C6370]">
            هتبقى منسقها وتاخد كود انضمام تديه لباقي مدرسين المدرسة.
          </p>
          <div>
            <label className={labelCls} htmlFor="school-name">اسم المدرسة</label>
            <input
              id="school-name"
              className={inputCls}
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              placeholder="مثال: مدرسة النور الابتدائية"
            />
          </div>
          <button
            type="button"
            disabled={busy === "create-school" || !schoolName.trim()}
            onClick={() =>
              act("create-school", () => post({ action: "create", name: schoolName }), "اتعملت المدرسة 🎉 ادي كودها لباقي المدرسين").then(
                (json) => {
                  if (json) setSchoolName("");
                }
              )
            }
            className="tactile-btn tactile-btn-primary px-4 py-3 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 min-h-[48px]"
          >
            <Plus className="w-4 h-4" /> إنشاء المدرسة
          </button>
        </div>
        <div className="rounded-2xl border border-dashed border-[#2457A7]/40 p-4 space-y-3 min-w-0">
          <h3 className="font-extrabold text-[#1F242B]">انضم لمدرسة بكود</h3>
          <p className="text-xs font-bold text-[#5C6370]">خد كود المدرسة من منسقها وادخله هنا.</p>
          <div>
            <label className={labelCls} htmlFor="school-join-code">كود المدرسة</label>
            <input
              id="school-join-code"
              className={`${inputCls} text-center tracking-[0.2em]`}
              dir="ltr"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
              placeholder="ABC123"
            />
          </div>
          <button
            type="button"
            disabled={busy === "join-school" || joinCode.length !== 6}
            onClick={() =>
              act("join-school", () => post({ action: "join", code: joinCode }), "انضميت للمدرسة 🎉 اربط فصلك بيها من فوق").then(
                (json) => {
                  if (json) setJoinCode("");
                }
              )
            }
            className="tactile-btn tactile-btn-primary px-4 py-3 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 min-h-[48px]"
          >
            <Building2 className="w-4 h-4" /> انضمام للمدرسة
          </button>
        </div>
      </div>
    </section>
  );
}
