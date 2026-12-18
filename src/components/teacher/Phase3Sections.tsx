"use client";

import React, { useEffect, useState } from "react";
import {
  Award,
  Ban,
  Building2,
  CheckCircle2,
  Copy,
  Hourglass,
  LogOut,
  RefreshCw,
  Trophy,
  UserMinus,
  Users,
} from "lucide-react";
import { formatArabicDate } from "@/lib/dates";

/**
 * School section for an APPROVED school member (one school per teacher):
 * - School card with name, role, active counts, and «مغادرة المدرسة» (with confirmation).
 * - For the school manager/coordinator ONLY:
 *   - School join code (to let teachers find the school and submit join requests)
 *   - Pending join requests (teacher name, request date) with approve / reject
 *   - School members list (aggregate class/student counts only) with remove (with confirmation)
 * - School honor board + aggregate class comparisons (all approved members).
 * Privacy: never exposes student home/family data or another school's data.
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
interface PendingTeacherRequest {
  id: string;
  teacher_name: string;
  status: "pending";
  requested_at: string;
}
interface SchoolMemberRow {
  id: string;
  name: string;
  role: "coordinator" | "teacher";
  joined_at: string;
  classes_count: number;
  students_count: number;
}
interface SchoolOverview {
  school: SchoolRow;
  honor: Array<{ rank: number; first_name: string; avatar: string; class_name: string; class_points: number }>;
  comparisons: ComparisonRow[];
  teachers: SchoolMemberRow[] | null;
  pending_requests: PendingTeacherRequest[] | null;
  classes: ComparisonRow[] | null;
  archived_classes_count: number | null;
}

export function Phase3Sections({
  schools,
  busy,
  act,
  refreshKey,
}: {
  schools: SchoolRow[];
  selectedClass?: { id: string; name: string; school_id: string | null; school_name: string | null } | null;
  busy: string;
  act: (key: string, fn: () => Promise<Response>, okMsg?: string) => Promise<unknown>;
  refreshKey: string;
}) {
  const school = schools[0] || null;
  const schoolId = school?.id;
  const [overviewState, setOverviewState] = useState<SchoolOverview | null>(null);
  // No school selected derives to no overview (the component renders
  // nothing then anyway) instead of an effect clearing the state.
  const overview = school ? overviewState : null;
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!schoolId) return;
    let alive = true;
    fetch(`/api/teacher/school?school_id=${encodeURIComponent(schoolId)}`, { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<SchoolOverview>) : null))
      .then((j) => {
        if (alive) setOverviewState(j);
      })
      .catch(() => {
        if (alive) setOverviewState(null);
      });
    return () => {
      alive = false;
    };
  }, [schoolId, refreshKey]);

  if (!school) return null;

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

  const isCoordinator = school.role === "coordinator";
  const otherMembers = (overview?.teachers || []).filter((t) => t.role !== "coordinator");

  return (
    <section className="tactile-card rounded-3xl p-4 sm:p-7 space-y-5 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2 break-words">
            <Building2 className="w-5 h-5 text-[#146B5E] shrink-0" aria-hidden="true" />
            <span>{school.name}</span>
          </h2>
          <p className="text-xs font-bold text-[#5C6370] mt-1">
            {isCoordinator ? "أنت منسق (مدير) المدرسة" : "مدرس معتمد في المدرسة"} • {school.teachers_count} مدرس •{" "}
            {school.classes_count} فصل نشط
          </p>
        </div>
        {!confirmLeave && (
          <button
            type="button"
            disabled={busy === "leave-school"}
            onClick={() => setConfirmLeave(true)}
            className="px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px] bg-[#C93B3B]/10 text-[#C93B3B] disabled:opacity-50 shrink-0"
          >
            <LogOut className="w-3.5 h-3.5 rtl:-scale-x-100" aria-hidden="true" /> مغادرة المدرسة
          </button>
        )}
      </div>

      {confirmLeave && (
        <div className="rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 p-4 space-y-3">
          <p className="text-xs font-bold text-[#1F242B] leading-relaxed">
            متأكد إنك عايز تغادر مدرسة «{school.name}»؟ صلاحياتك في المدرسة وفصولها هتنتهي فوراً وفصولك فيها
            هتتأرشف من غير ما حسابك أو بيانات الطلاب في البيت تتأثر.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy === "leave-school"}
              onClick={() =>
                act("leave-school", () => post({ action: "leave" }), "غادرت المدرسة").then(() => {
                  setConfirmLeave(false);
                })
              }
              className="px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px] bg-[#C93B3B] text-[#FFFDF9] disabled:opacity-50"
            >
              تأكيد مغادرة المدرسة
            </button>
            <button
              type="button"
              onClick={() => setConfirmLeave(false)}
              className="tactile-btn tactile-btn-soft px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px]"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {/* Coordinator: school join code (request-only) */}
      {isCoordinator && school.join_code && (
        <div className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-4 space-y-3 min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-2xl bg-[#FFFDF9] border border-dashed border-[#146B5E]/50 px-4 py-2.5 text-center max-w-full">
              <div className="text-[11px] font-extrabold text-[#5C6370]">كود طلب الانضمام للمدرسة</div>
              <div className="text-2xl font-extrabold tracking-[0.2em] text-[#146B5E]" dir="ltr">
                {school.join_code}
              </div>
              <div className={`text-[11px] font-extrabold ${school.code_active ? "text-[#146B5E]" : "text-[#C93B3B]"}`}>
                {school.code_active ? "الكود شغال" : "الكود ملغي"}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(school.join_code || "").catch(() => {});
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px]"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" /> {copied ? "اتنسخ ✓" : "نسخ الكود"}
              </button>
              {school.code_active ? (
                <button
                  type="button"
                  disabled={busy === `school-code-${school.id}`}
                  onClick={() =>
                    act(
                      `school-code-${school.id}`,
                      () => patch({ action: "deactivate", school_id: school.id }),
                      "اتلغى كود المدرسة"
                    )
                  }
                  className="px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px] bg-[#C93B3B]/10 text-[#C93B3B] disabled:opacity-50"
                >
                  <Ban className="w-3.5 h-3.5" aria-hidden="true" /> إلغاء الكود
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy === `school-code-${school.id}`}
                  onClick={() =>
                    act(
                      `school-code-${school.id}`,
                      () => patch({ action: "activate", school_id: school.id }),
                      "كود المدرسة اشتغل تاني"
                    )
                  }
                  className="px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px] bg-[#146B5E] text-[#FFFDF9] disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> تشغيل الكود
                </button>
              )}
              <button
                type="button"
                disabled={busy === `school-code-${school.id}`}
                onClick={() =>
                  act(
                    `school-code-${school.id}`,
                    () => patch({ action: "rotate", school_id: school.id }),
                    "اتعمل كود مدرسة جديد والقديم بطل يشتغل"
                  )
                }
                className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px] disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> كود جديد
              </button>
            </div>
          </div>
          <p className="text-xs font-bold text-[#5C6370]">
            الكود ده بيوصل المدرس لطلب الانضمام بس — مفيش عضوية فورية، وكل طلب بيحتاج موافقتك من القائمة بالأسفل.
          </p>
        </div>
      )}

      {/* Coordinator: pending teacher join requests */}
      {isCoordinator && overview?.pending_requests && (
        <div className="space-y-2.5 min-w-0" aria-label="طلبات انضمام المدرسين">
          <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
            <Hourglass className="w-5 h-5 text-[#9A6B16] shrink-0" aria-hidden="true" />
            <span>طلبات انضمام المدرسين ({overview.pending_requests.length})</span>
          </h3>
          {overview.pending_requests.length === 0 ? (
            <p className="text-sm font-bold text-[#5C6370] rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-4">
              مفيش طلبات انضمام مدرسين قيد المراجعة دلوقتي.
            </p>
          ) : (
            <div className="space-y-2">
              {overview.pending_requests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-4 flex flex-wrap items-center justify-between gap-3 min-w-0"
                >
                  <div className="min-w-0">
                    <div className="font-extrabold text-[#1F242B] break-words">{req.teacher_name}</div>
                    <div className="text-xs font-bold text-[#5C6370]">
                      تاريخ الطلب:{" "}
                      <time dateTime={req.requested_at}>
                        <bdi dir="rtl" className="inline-block tabular-nums">
                          {formatArabicDate(req.requested_at)}
                        </bdi>
                      </time>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy === `req-${req.id}`}
                      onClick={() =>
                        act(
                          `req-${req.id}`,
                          () => post({ action: "decide_request", request_id: req.id, decision: "approve" }),
                          `تم اعتماد ${req.teacher_name} في المدرسة 🎉`
                        )
                      }
                      className="px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px] bg-[#146B5E] text-[#FFFDF9] disabled:opacity-50"
                    >
                      موافقة
                    </button>
                    <button
                      type="button"
                      disabled={busy === `req-${req.id}`}
                      onClick={() =>
                        act(
                          `req-${req.id}`,
                          () => post({ action: "decide_request", request_id: req.id, decision: "reject" }),
                          `تم رفض طلب ${req.teacher_name}`
                        )
                      }
                      className="px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px] bg-[#C93B3B]/10 text-[#C93B3B] disabled:opacity-50"
                    >
                      رفض
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Coordinator: school members list (aggregate-only + remove with confirmation) */}
      {isCoordinator && overview?.teachers && (
        <div className="space-y-2.5 min-w-0" aria-label="أعضاء المدرسة">
          <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
            <Users className="w-5 h-5 text-[#7A4FB5] shrink-0" aria-hidden="true" />
            <span>أعضاء المدرسة ({overview.teachers.length})</span>
          </h3>
          <p className="text-xs font-bold text-[#5C6370]">
            أرقام مجمعة بس لكل مدرس في مدرستك — بدون بيانات طلاب فردية من فصول غيرك أو بيانات البيت.
          </p>
          {otherMembers.length === 0 && (
            <p className="text-xs font-bold text-[#5C6370] rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-3.5">
              مفيش مدرسين غيرك في المدرسة لسه. شارك كود المدرسة مع المدرسين عشان يبعتوا طلبات انضمام.
            </p>
          )}
          <div className="grid gap-2.5 sm:grid-cols-2">
            {overview.teachers.map((t) => {
              const confirming = confirmRemoveId === t.id;
              return (
                <div
                  key={t.id}
                  className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-4 space-y-2.5 min-w-0"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-extrabold text-[#1F242B] break-words">
                        {t.name}
                        {t.role === "coordinator" && (
                          <span className="text-[#146B5E] text-xs"> (المنسق)</span>
                        )}
                      </div>
                      <div className="text-xs font-bold text-[#5C6370]">
                        {t.classes_count} فصل نشط • {t.students_count} طالب معتمد
                      </div>
                    </div>
                    {t.role !== "coordinator" && !confirming && (
                      <button
                        type="button"
                        disabled={busy === `rem-${t.id}`}
                        onClick={() => setConfirmRemoveId(t.id)}
                        className="px-3 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px] bg-[#C93B3B]/10 text-[#C93B3B] disabled:opacity-50 shrink-0"
                      >
                        <UserMinus className="w-3.5 h-3.5" aria-hidden="true" /> إزالة
                      </button>
                    )}
                  </div>
                  {confirming && (
                    <div className="rounded-xl bg-[#C93B3B]/10 border border-[#C93B3B]/25 p-3 space-y-2">
                      <p className="text-xs font-bold text-[#1F242B]">
                        إزالة «{t.name}» من المدرسة؟ هتتقطع صلاحياته فوراً وفصوله هتتأرشف بدون حذف حسابه أو بيانات
                        الطلاب في البيت.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy === `rem-${t.id}`}
                          onClick={() =>
                            act(
                              `rem-${t.id}`,
                              () => post({ action: "remove_member", member_id: t.id }),
                              `تمت إزالة ${t.name} من المدرسة`
                            ).then(() => setConfirmRemoveId(""))
                          }
                          className="px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px] bg-[#C93B3B] text-[#FFFDF9] disabled:opacity-50"
                        >
                          تأكيد الإزالة
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId("")}
                          className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px]"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {typeof overview.archived_classes_count === "number" && overview.archived_classes_count > 0 && (
            <p className="text-xs font-bold text-[#5C6370]">
              يوجد {overview.archived_classes_count} فصل مؤرشف محفوظ في سجل المدرسة لمدرسين غادروا أو تمت إزالتهم.
            </p>
          )}
        </div>
      )}

      {/* Honor board & aggregate class comparisons */}
      {overview && (
        <div className="space-y-4">
          <div className="space-y-2">
            <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
              <Trophy className="w-5 h-5 text-[#E6A817] shrink-0" aria-hidden="true" />
              <span>لوحة شرف «{overview.school.name}»</span>
            </h3>
            {overview.honor.length === 0 ? (
              <p className="text-sm font-bold text-[#5C6370]">
                لسه مفيش طلاب معتمدين في فصول المدرسة. اعمل فصلك ووافق على طلبات طلابك.
              </p>
            ) : (
              <ol className="space-y-2">
                {overview.honor.map((h) => (
                  <li
                    key={h.rank}
                    className="flex items-center gap-2.5 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] px-3.5 py-2.5 min-w-0"
                  >
                    <span className="font-extrabold text-[#9A6B16] w-7 text-center shrink-0">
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
              <Award className="w-5 h-5 text-[#2457A7] shrink-0" aria-hidden="true" />
              <span>مقارنة فصول المدرسة (أرقام مجمعة)</span>
            </h3>
            {overview.comparisons.length === 0 ? (
              <p className="text-sm font-bold text-[#5C6370]">لسه مفيش فصول نشطة في المدرسة.</p>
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
        </div>
      )}
    </section>
  );
}
