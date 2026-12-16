"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Award,
  Ban,
  CheckCircle2,
  ClipboardList,
  Copy,
  GraduationCap,
  Hourglass,
  LogOut,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PublicShell } from "@/components/PublicShell";
import { LegalFooter } from "@/components/LegalFooter";
import { ChildAvatarBadge } from "@/components/ChildAvatarBadge";
import { GRADE_OPTIONS } from "@/lib/grades";
import {
  Phase2Sections,
  type CertificateRow,
  type CompetitionRow,
  type ScheduleRow,
  type WeeklyReport,
} from "@/components/teacher/Phase2Sections";
import { Phase3Sections, type SchoolRow } from "@/components/teacher/Phase3Sections";

/**
 * «للمدرسين»: the teacher's class — join code, join requests, class-only
 * student follow-up, class quizzes + results, and the class honor board.
 * No private teacher-student contact anywhere; the teacher only ever sees
 * first names, avatars, grades, and class-quiz data.
 */

interface PublicClass {
  id: string;
  school_id: string | null;
  school_name: string | null;
  name: string;
  subject: string;
  grade_level: string;
  join_code: string;
  code_active: boolean;
}
interface PendingRequest {
  member_id: string;
  first_name: string;
  avatar: string;
  grade_level: string;
  requested_at: string;
}
interface StudentRow {
  member_id: string;
  first_name: string;
  avatar: string;
  grade_level: string;
  class_quizzes_done: number;
  class_average_pct: number | null;
  last_class_activity_at: string | null;
  class_points: number;
}
interface HonorRow {
  rank: number;
  first_name: string;
  avatar: string;
  class_points: number;
}
interface QuizChild {
  assignment_id: string;
  first_name: string;
  avatar: string;
  status: string;
  score: number;
  total: number;
  pct: number;
  attempts_count: number;
  wrong?: Array<{ id: string; prompt: string; given: string; correct_answer: string }>;
}
interface QuizRow {
  id: string;
  title: string;
  subject_name: string;
  total: number;
  due_at: string | null;
  created_at: string;
  children: QuizChild[];
}
interface ClassSummary extends PublicClass {
  students_count: number;
  pending_count: number;
}
interface Dashboard {
  teacher: { id: string; name: string };
  class: PublicClass | null;
  classes: ClassSummary[];
  schools: SchoolRow[];
  pending: PendingRequest[];
  students: StudentRow[];
  honor: HonorRow[];
  quizzes: QuizRow[];
  schedules: ScheduleRow[];
  competitions: CompetitionRow[];
  certificates: CertificateRow[];
  weekly_report: WeeklyReport;
}
interface SubjectOption {
  id: string;
  name: string;
  questions: number;
  units: Array<{ id: string; name: string; questions: number }>;
}
interface CustomDraft {
  prompt: string;
  options: string[];
  correct: number;
}

const inputCls =
  "w-full px-4 py-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold text-[#1F242B] outline-none focus:border-[#2457A7]";
const labelCls = "block text-xs font-extrabold text-[#1F242B] mb-1.5";

function TeacherContent() {
  const searchParams = useSearchParams();
  const pendingApproval = searchParams.get("authError") === "pending_approval";
  const [data, setData] = useState<Dashboard | null>(null);
  const [gate, setGate] = useState<{ code: string; error: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [selectedClassId, setSelectedClassId] = useState("");
  const [addingClass, setAddingClass] = useState(false);
  const [classSchoolId, setClassSchoolId] = useState("");

  // create-class form
  const [className, setClassName] = useState("");
  const [classSubject, setClassSubject] = useState("");
  const [classGrade, setClassGrade] = useState(GRADE_OPTIONS[5]?.value || "");

  // quiz form
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [bankAvailable, setBankAvailable] = useState(false);
  const [mixedGrades, setMixedGrades] = useState(false);
  const [quizTitle, setQuizTitle] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [unitIds, setUnitIds] = useState<string[]>([]);
  const [bankCount, setBankCount] = useState(5);
  const [custom, setCustom] = useState<CustomDraft[]>([]);
  const [dueDate, setDueDate] = useState("");
  const [timeLimit, setTimeLimit] = useState("");
  const [selectedMembers, setSelectedMembers] = useState<Set<string> | null>(null);
  const [openQuiz, setOpenQuiz] = useState<QuizRow | null>(null);

  const load = useCallback(async (classIdOverride?: string) => {
    setLoading(true);
    try {
      const wanted = classIdOverride ?? selectedClassId;
      const res = await fetch(
        `/api/teacher/class${wanted ? `?class_id=${encodeURIComponent(wanted)}` : ""}`,
        { cache: "no-store" }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setGate({ code: String(json.code || ""), error: String(json.error || "تعذر التحميل") });
        setData(null);
        return;
      }
      setGate(null);
      setData(json as Dashboard);
      setSelectedMembers(null);
      setOpenQuiz(null);
      const loadedClass = (json as Dashboard).class;
      if (loadedClass) setSelectedClassId(loadedClass.id);
      if (loadedClass) {
        const optRes = await fetch(`/api/teacher/quiz?class_id=${encodeURIComponent(loadedClass.id)}`, {
          cache: "no-store",
        });
        if (optRes.ok) {
          const opt = await optRes.json();
          setSubjects(Array.isArray(opt.subjects) ? opt.subjects : []);
          setBankAvailable(Boolean(opt.bank_available));
          setMixedGrades(Boolean(opt.mixed_grades));
        }
      }
    } catch {
      setGate({ code: "", error: "تعذر الاتصال بالسيرفر" });
    } finally {
      setLoading(false);
    }
  }, [selectedClassId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (data && selectedMembers === null) {
      setSelectedMembers(new Set(data.students.map((s) => s.member_id)));
    }
  }, [data, selectedMembers]);

  const act = async (
    key: string,
    fn: () => Promise<Response>,
    okMsg?: string,
    selectFrom?: (json: Record<string, unknown>) => string | undefined
  ) => {
    setBusy(key);
    setError("");
    setNotice("");
    try {
      const res = await fn();
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "حصلت مشكلة، حاول تاني");
      if (okMsg) setNotice(okMsg);
      setSelectedMembers(null);
      await load(selectFrom?.(json as Record<string, unknown>));
      return json;
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
      return null;
    } finally {
      setBusy("");
    }
  };

  const logout = async () => {
    await fetch("/api/auth/parent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    }).catch(() => {});
    window.location.href = "/teacher";
  };

  if (loading && !data && !gate) {
    return (
      <div className="retro-paper-bg min-h-dvh flex items-center justify-center px-4">
        <div className="max-w-md w-full h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />
      </div>
    );
  }

  if (gate) {
    return (
      <PublicShell maxWidth="reading" backHref="/login" backLabel="دخول الطالب">
        <div className="max-w-md mx-auto w-full space-y-5">
          <section className="tactile-card rounded-3xl p-6 sm:p-8 text-center space-y-4 bg-[#FFFDF9]">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#146B5E]/12 text-[#146B5E]">
              <GraduationCap className="h-8 w-8" aria-hidden="true" />
            </span>
            <h1 className="text-2xl font-extrabold text-[#1F242B]">للمدرسين</h1>
            {pendingApproval || gate.code === "login" ? (
              <>
                <p className="text-sm font-bold text-[#5C6370] leading-relaxed">
                  {pendingApproval
                    ? "طلبك وصل ولسه في انتظار اعتماد إدارة رفيق. أول ما تتقبل كمدرس هتقدر تعمل فصلك من هنا."
                    : "سجّل دخولك بحساب جوجل، وإدارة رفيق هتعتمد حسابك كمدرس. بعد الاعتماد هتعمل فصلك وتضم طلابك بكود انضمام."}
                </p>
                <a
                  href="/api/auth/google/start"
                  className="tactile-btn tactile-btn-primary w-full min-h-[48px] px-4 py-3 rounded-2xl text-sm font-extrabold inline-flex items-center justify-center gap-2"
                >
                  تسجيل الدخول بجوجل
                </a>
              </>
            ) : (
              <p className="text-sm font-bold text-[#5C6370] leading-relaxed">{gate.error}</p>
            )}
            <div className="flex flex-wrap justify-center gap-3 text-xs font-bold pt-1">
              <Link href="/parent" className="retro-link hover:underline min-h-[44px] inline-flex items-center px-2">
                لوحة ولي الأمر
              </Link>
              <Link href="/login" className="retro-link hover:underline min-h-[44px] inline-flex items-center px-2">
                دخول الطالب
              </Link>
            </div>
          </section>
          <LegalFooter />
        </div>
      </PublicShell>
    );
  }

  if (!data) return null;
  const cls = data.class;
  const subject = subjects.find((s) => s.id === subjectId);

  return (
    <AppShell variant="parent">
    <div className="max-w-4xl mx-auto space-y-5 pb-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B] flex items-center gap-2.5">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#146B5E]/12 text-[#146B5E]">
              <GraduationCap className="h-6 w-6" aria-hidden="true" />
            </span>
            فصول المدرس
          </h1>
          <p className="text-sm font-bold text-[#5C6370] mt-1">
            أهلاً {data.teacher.name} — هنا فصولك وطلابك وكويزات كل فصل ومدرستك.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => load()}
            className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> تحديث
          </button>
          <button
            type="button"
            onClick={logout}
            className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px]"
          >
            <LogOut className="w-3.5 h-3.5 rtl:-scale-x-100" /> خروج
          </button>
        </div>
      </header>

      {error && (
        <div className="p-3.5 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-sm font-bold text-[#C93B3B]">{error}</div>
      )}
      {notice && (
        <div className="p-3.5 rounded-2xl bg-[#146B5E]/10 border border-[#146B5E]/30 text-sm font-bold text-[#146B5E]">{notice}</div>
      )}

      {(data.classes || []).length > 0 && (
        <section className="tactile-card rounded-3xl p-4 sm:p-5 space-y-3" aria-label="مبدّل الفصول">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-extrabold text-[#1F242B]">فصولي ({(data.classes || []).length} من 10)</h2>
            <button
              type="button"
              onClick={() => setAddingClass(!addingClass)}
              aria-expanded={addingClass}
              className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px]"
            >
              <Plus className="w-3.5 h-3.5" /> {addingClass ? "اقفل نموذج الفصل الجديد" : "فصل جديد"}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {(data.classes || []).map((c) => {
              const active = cls?.id === c.id && !addingClass;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setAddingClass(false);
                    setSelectedClassId(c.id);
                    load(c.id);
                  }}
                  className={`px-3.5 py-2.5 rounded-2xl text-xs font-extrabold cursor-pointer min-h-[44px] text-start min-w-0 ${
                    active
                      ? "bg-[#146B5E] text-[#FFFDF9]"
                      : "bg-[#FAF6EE] border border-[#E4D9C8] text-[#1F242B]"
                  }`}
                >
                  <span className="block truncate max-w-[220px]">{c.name}</span>
                  <span className={`block text-[10px] ${active ? "text-[#FFFDF9]/85" : "text-[#5C6370]"}`}>
                    {c.subject} • {c.students_count} طالب
                    {c.pending_count > 0 ? ` • ${c.pending_count} طلب مستني` : ""}
                    {c.school_name ? ` • ${c.school_name}` : ""}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {!cls || addingClass ? (
        <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-4">
          <h2 className="text-lg font-extrabold text-[#1F242B]">{cls ? "اعمل فصل جديد" : "اعمل فصلك"}</h2>
          <p className="text-sm font-bold text-[#5C6370]">
            تقدر تعمل لحد 10 فصول، وكل فصل له كود انضمام وطلاب وكويزات لوحده. كل طلب انضمام بيعدي عليك توافق أو ترفض، وتقدر تربط الفصل بمدرستك.
          </p>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls} htmlFor="class-name">اسم الفصل</label>
              <input id="class-name" className={inputCls} value={className} onChange={(e) => setClassName(e.target.value)} placeholder="مثال: رابعة أول رياضيات" />
            </div>
            <div>
              <label className={labelCls} htmlFor="class-subject">المادة</label>
              <input id="class-subject" className={inputCls} value={classSubject} onChange={(e) => setClassSubject(e.target.value)} placeholder="مثال: رياضيات" />
            </div>
            <div>
              <label className={labelCls} htmlFor="class-grade">الصف</label>
              <select id="class-grade" className={inputCls} value={classGrade} onChange={(e) => setClassGrade(e.target.value)}>
                {GRADE_OPTIONS.map((g) => (
                  <option key={g.value} value={g.value}>{g.value}</option>
                ))}
              </select>
            </div>
          </div>
          {(data.schools || []).length > 0 && (
            <div>
              <label className={labelCls} htmlFor="class-school">المدرسة (اختياري)</label>
              <select id="class-school" className={inputCls} value={classSchoolId} onChange={(e) => setClassSchoolId(e.target.value)}>
                <option value="">من غير مدرسة</option>
                {(data.schools || []).map((sc) => (
                  <option key={sc.id} value={sc.id}>{sc.name}</option>
                ))}
              </select>
            </div>
          )}
          <button
            type="button"
            disabled={busy === "create" || !className.trim() || !classSubject.trim()}
            onClick={() =>
              act(
                "create",
                () =>
                  fetch("/api/teacher/class", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      name: className,
                      subject: classSubject,
                      grade_level: classGrade,
                      school_id: classSchoolId || null,
                    }),
                  }),
                "اتعمل فصلك 🎉 ادي كود الانضمام لطلابك",
                (json) => (json.class as { id?: string } | undefined)?.id
              ).then((json) => {
                if (json) {
                  setAddingClass(false);
                  setClassName("");
                  setClassSubject("");
                  setClassSchoolId("");
                }
              })
            }
            className="tactile-btn tactile-btn-primary px-5 py-3 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 min-h-[48px]"
          >
            <Plus className="w-4 h-4" /> إنشاء الفصل
          </button>
        </section>
      ) : (
        <>
          {/* Class + join code */}
          <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-extrabold text-[#1F242B]">{cls.name}</h2>
                <p className="text-sm font-bold text-[#5C6370]">
                  {cls.subject} • {cls.grade_level} • {data.students.length} طالب معتمد
                  {cls.school_name ? ` • 🏫 ${cls.school_name}` : ""}
                </p>
              </div>
              <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${cls.code_active ? "bg-[#146B5E]/12 text-[#146B5E]" : "bg-[#C93B3B]/12 text-[#C93B3B]"}`}>
                {cls.code_active ? "كود الانضمام شغال" : "كود الانضمام ملغي"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-2xl bg-[#FAF6EE] border border-dashed border-[#2457A7]/50 px-5 py-3 text-center">
                <div className="text-[11px] font-extrabold text-[#5C6370]">كود انضمام الطلاب</div>
                <div className="text-3xl font-extrabold tracking-[0.2em] text-[#2457A7]" dir="ltr">{cls.join_code}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(cls.join_code).then(() => setNotice("اتنسخ الكود ✅")).catch(() => {})}
                  className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px]"
                >
                  <Copy className="w-3.5 h-3.5" /> نسخ
                </button>
                {cls.code_active ? (
                  <button
                    type="button"
                    disabled={busy === "code"}
                    onClick={() =>
                      act("code", () =>
                        fetch("/api/teacher/class", {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ action: "deactivate", class_id: cls.id }),
                        }), "اتلغى الكود. محدش هيقدر يطلب انضمام بيه")
                    }
                    className="px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px] bg-[#C93B3B]/10 text-[#C93B3B] disabled:opacity-50"
                  >
                    <Ban className="w-3.5 h-3.5" /> إلغاء الكود
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy === "code"}
                    onClick={() =>
                      act("code", () =>
                        fetch("/api/teacher/class", {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ action: "activate", class_id: cls.id }),
                        }), "الكود اشتغل تاني")
                    }
                    className="px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px] bg-[#146B5E] text-[#FFFDF9] disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> تشغيل الكود
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy === "code"}
                  onClick={() =>
                    act("code", () =>
                      fetch("/api/teacher/class", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ action: "rotate", class_id: cls.id }),
                      }), "اتعمل كود جديد والقديم بطل يشتغل")
                  }
                  className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px] disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> كود جديد
                </button>
              </div>
            </div>
            <p className="text-xs font-bold text-[#5C6370]">
              الطالب بيدخل الكود من صفحة «فصلي» في حسابه، وطلب الانضمام بيوصلك هنا. ولي أمر الطالب بيوصله تنبيه أول ما توافق، ويقدر ينسحب بابنه في أي وقت.
            </p>
          </section>

          {/* Pending requests */}
          <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-3">
            <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
              <Hourglass className="w-5 h-5 text-[#9A6B16]" /> طلبات الانضمام ({data.pending.length})
            </h2>
            {data.pending.length === 0 ? (
              <p className="text-sm font-bold text-[#5C6370]">مفيش طلبات مستنية دلوقتي.</p>
            ) : (
              data.pending.map((r) => (
                <div key={r.member_id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <ChildAvatarBadge avatar={r.avatar} size="md" />
                    <div>
                      <div className="font-extrabold text-[#1F242B]">{r.first_name}</div>
                      <div className="text-xs font-bold text-[#5C6370]">{r.grade_level}</div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy === r.member_id}
                      onClick={() =>
                        act(r.member_id, () =>
                          fetch(`/api/teacher/members/${r.member_id}`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ action: "approve", class_id: cls.id }),
                          }), `اتقبل ${r.first_name} في الفصل 🎉`)
                      }
                      className="px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px] bg-[#146B5E] text-[#FFFDF9] disabled:opacity-50"
                    >
                      موافقة
                    </button>
                    <button
                      type="button"
                      disabled={busy === r.member_id}
                      onClick={() =>
                        act(r.member_id, () =>
                          fetch(`/api/teacher/members/${r.member_id}`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ action: "reject", class_id: cls.id }),
                          }), "اترفض الطلب")
                      }
                      className="px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px] bg-[#C93B3B]/10 text-[#C93B3B] disabled:opacity-50"
                    >
                      رفض
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>

          {/* Students follow-up */}
          <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-3">
            <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
              <Users className="w-5 h-5 text-[#2457A7]" /> طلاب الفصل ومتابعتهم ({data.students.length})
            </h2>
            <p className="text-xs font-bold text-[#5C6370]">المتابعة دي لبيانات الفصل بس: كويزات الفصل ودرجاتها ونقاط الفصل.</p>
            {data.students.length === 0 ? (
              <p className="text-sm font-bold text-[#5C6370]">لسه مفيش طلاب معتمدين. ادي الكود لطلابك ووافق على طلباتهم.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {data.students.map((s) => (
                  <div key={s.member_id} className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-4 space-y-2">
                    <div className="flex items-center gap-3">
                      <ChildAvatarBadge avatar={s.avatar} size="md" />
                      <div className="min-w-0">
                        <div className="font-extrabold text-[#1F242B] truncate">{s.first_name}</div>
                        <div className="text-xs font-bold text-[#5C6370]">{s.grade_level}</div>
                      </div>
                      <span className="ms-auto px-2.5 py-1 rounded-full bg-[#E6A817]/15 text-[#9A6B16] text-xs font-extrabold">
                        ⭐ {s.class_points} نقطة فصل
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center text-xs font-extrabold text-[#1F242B]">
                      <div className="rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] p-2">
                        {s.class_quizzes_done}
                        <div className="text-[10px] text-[#5C6370]">كويز خلّصه</div>
                      </div>
                      <div className="rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] p-2">
                        {s.class_average_pct === null ? "—" : `${s.class_average_pct}%`}
                        <div className="text-[10px] text-[#5C6370]">متوسط الدرجات</div>
                      </div>
                      <div className="rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] p-2">
                        {s.last_class_activity_at
                          ? new Date(s.last_class_activity_at).toLocaleDateString("ar-EG", { day: "numeric", month: "short" })
                          : "—"}
                        <div className="text-[10px] text-[#5C6370]">آخر نشاط بالفصل</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Honor board */}
          {data.honor.length > 0 && (
            <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-3">
              <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
                <Award className="w-5 h-5 text-[#E6A817]" /> لوحة شرف الفصل
              </h2>
              <ol className="space-y-2">
                {data.honor.map((h) => (
                  <li key={h.rank} className="flex items-center gap-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] px-4 py-2.5">
                    <span className="font-extrabold text-[#9A6B16] w-8 text-center">
                      {h.rank === 1 ? "🥇" : h.rank === 2 ? "🥈" : h.rank === 3 ? "🥉" : h.rank}
                    </span>
                    <ChildAvatarBadge avatar={h.avatar} size="md" />
                    <span className="font-extrabold text-[#1F242B]">{h.first_name}</span>
                    <span className="ms-auto text-sm font-extrabold text-[#5C6370]">⭐ {h.class_points}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Create class quiz */}
          <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-4">
            <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-[#7A4FB5]" /> كويز فصل جديد
            </h2>
            {data.students.length === 0 ? (
              <p className="text-sm font-bold text-[#5C6370]">اقبل طلاب في الفصل الأول عشان تقدر تعمل كويز.</p>
            ) : (
              <>
                {mixedGrades && (
                  <p className="p-3 rounded-2xl bg-[#9A6B16]/10 border border-[#9A6B16]/30 text-xs font-bold text-[#9A6B16]">
                    طلاب الفصل في صفوف مختلفة، فبنك الأسئلة مش هيشتغل. اكتب الأسئلة بإيدك (بتشتغل دايماً) أو اختار طلاب صف واحد.
                  </p>
                )}
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls} htmlFor="quiz-title">عنوان الكويز</label>
                    <input id="quiz-title" className={inputCls} value={quizTitle} onChange={(e) => setQuizTitle(e.target.value)} placeholder={`مثال: كويز ${cls.subject} الأسبوعي`} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="quiz-subject">مادة بنك الأسئلة</label>
                    <select
                      id="quiz-subject"
                      className={inputCls}
                      value={subjectId}
                      disabled={!bankAvailable}
                      onChange={(e) => { setSubjectId(e.target.value); setUnitIds([]); }}
                    >
                      <option value="">من غير بنك (أسئلة مكتوبة بس)</option>
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>{s.name} ({s.questions} سؤال)</option>
                      ))}
                    </select>
                  </div>
                </div>
                {subject && subject.units.length > 0 && (
                  <div>
                    <span className={labelCls}>الدروس (سيبها فاضية = المادة كلها)</span>
                    <div className="flex flex-wrap gap-2">
                      {subject.units.map((u) => {
                        const on = unitIds.includes(u.id);
                        return (
                          <button
                            key={u.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => setUnitIds(on ? unitIds.filter((x) => x !== u.id) : [...unitIds, u.id])}
                            className={`px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px] ${on ? "bg-[#2457A7] text-[#FFFDF9]" : "bg-[#FAF6EE] border border-[#E4D9C8] text-[#1F242B]"}`}
                          >
                            {u.name} ({u.questions})
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className={labelCls} htmlFor="quiz-bank">أسئلة من البنك</label>
                    <input id="quiz-bank" type="number" min={0} max={50} className={inputCls} value={bankCount} disabled={!subjectId}
                      onChange={(e) => setBankCount(Math.max(0, Math.min(50, Number(e.target.value) || 0)))} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="quiz-due">موعد التسليم</label>
                    <input id="quiz-due" type="date" className={inputCls} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="quiz-time">الوقت (دقيقة)</label>
                    <input id="quiz-time" type="number" min={1} max={180} className={inputCls} value={timeLimit} placeholder="من غير حد"
                      onChange={(e) => setTimeLimit(e.target.value)} />
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className={labelCls}>أسئلة مكتوبة بإيدك ({custom.length})</span>
                    <button
                      type="button"
                      onClick={() => setCustom([...custom, { prompt: "", options: ["", "", "", ""], correct: 0 }])}
                      className="tactile-btn tactile-btn-soft px-3 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px]"
                    >
                      <Plus className="w-3.5 h-3.5" /> ضيف سؤال
                    </button>
                  </div>
                  {custom.map((c, i) => (
                    <div key={i} className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-3.5 space-y-2.5">
                      <div className="flex gap-2">
                        <input
                          className={inputCls}
                          value={c.prompt}
                          placeholder={`نص السؤال ${i + 1}`}
                          aria-label={`نص السؤال ${i + 1}`}
                          onChange={(e) => setCustom(custom.map((x, j) => (j === i ? { ...x, prompt: e.target.value } : x)))}
                        />
                        <button
                          type="button"
                          aria-label="حذف السؤال"
                          onClick={() => setCustom(custom.filter((_, j) => j !== i))}
                          className="shrink-0 w-11 rounded-xl bg-[#C93B3B]/10 text-[#C93B3B] flex items-center justify-center cursor-pointer min-h-[44px]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-2">
                        {c.options.map((opt, k) => (
                          <label key={k} className="flex items-center gap-2">
                            <input
                              type="radio"
                              name={`correct-${i}`}
                              checked={c.correct === k}
                              onChange={() => setCustom(custom.map((x, j) => (j === i ? { ...x, correct: k } : x)))}
                              aria-label={`الاختيار ${k + 1} هو الصحيح`}
                              className="w-5 h-5 shrink-0 accent-[#146B5E]"
                            />
                            <input
                              className={inputCls}
                              value={opt}
                              placeholder={`اختيار ${k + 1}${k === c.correct ? " (الصح ✓)" : ""}`}
                              aria-label={`اختيار ${k + 1} للسؤال ${i + 1}`}
                              onChange={(e) =>
                                setCustom(custom.map((x, j) => (j === i ? { ...x, options: x.options.map((o, m) => (m === k ? e.target.value : o)) } : x)))
                              }
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div>
                  <span className={labelCls}>الكويز يروح لمين؟</span>
                  <div className="flex flex-wrap gap-2">
                    {data.students.map((s) => {
                      const on = selectedMembers?.has(s.member_id) ?? true;
                      return (
                        <button
                          key={s.member_id}
                          type="button"
                          aria-pressed={on}
                          onClick={() => {
                            const next = new Set(selectedMembers || data.students.map((x) => x.member_id));
                            if (on) next.delete(s.member_id);
                            else next.add(s.member_id);
                            setSelectedMembers(next);
                          }}
                          className={`px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px] inline-flex items-center gap-1.5 ${on ? "bg-[#146B5E] text-[#FFFDF9]" : "bg-[#FAF6EE] border border-[#E4D9C8] text-[#5C6370]"}`}
                        >
                          <span aria-hidden="true">{s.avatar}</span> {s.first_name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy === "quiz" || !quizTitle.trim() || ((subjectId ? bankCount : 0) + custom.length === 0)}
                  onClick={() =>
                    act(
                      "quiz",
                      () =>
                        fetch("/api/teacher/quiz", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            class_id: cls.id,
                            title: quizTitle,
                            subject_id: subjectId,
                            unit_ids: unitIds,
                            bank_count: subjectId ? bankCount : 0,
                            custom: custom.map((c) => ({
                              prompt: c.prompt,
                              options: c.options,
                              correct: c.correct,
                            })),
                            due_date: dueDate || null,
                            time_limit_min: timeLimit ? Number(timeLimit) : null,
                            member_ids: selectedMembers ? [...selectedMembers] : [],
                          }),
                        }),
                      "اتعمل الكويز ووصل للطلاب 🎉"
                    ).then((json) => {
                      if (json) {
                        setQuizTitle("");
                        setCustom([]);
                      }
                    })
                  }
                  className="tactile-btn tactile-btn-primary px-5 py-3 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 min-h-[48px]"
                >
                  <ClipboardList className="w-4 h-4" /> إنشاء الكويز وإرساله
                </button>
              </>
            )}
          </section>

          {/* Quiz results */}
          <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-3">
            <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-[#7A4FB5]" /> كويزات الفصل ونتائجها ({data.quizzes.length})
            </h2>
            {data.quizzes.length === 0 ? (
              <p className="text-sm font-bold text-[#5C6370]">لسه معملتش كويزات للفصل.</p>
            ) : (
              data.quizzes.map((q) => {
                const done = q.children.filter((c) => c.status === "done").length;
                const open = openQuiz?.id === q.id ? openQuiz : null;
                return (
                  <div key={q.id} className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-extrabold text-[#1F242B] truncate">{q.title}</div>
                        <div className="text-xs font-bold text-[#5C6370]">
                          {q.subject_name} • {q.total} سؤال • خلّصه {done} من {q.children.length}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          if (open) return setOpenQuiz(null);
                          const res = await fetch(`/api/teacher/quiz/${q.id}?class_id=${encodeURIComponent(cls.id)}`, { cache: "no-store" });
                          if (res.ok) setOpenQuiz((await res.json()).quiz as QuizRow);
                        }}
                        className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px]"
                      >
                        {open ? "اقفل النتائج" : "شوف النتائج"}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {q.children.map((c) => (
                        <span key={c.assignment_id} className="px-2.5 py-1.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-extrabold text-[#1F242B] inline-flex items-center gap-1.5">
                          <span aria-hidden="true">{c.avatar}</span> {c.first_name}
                          {c.status === "done" ? (
                            <span className="text-[#146B5E]">{c.score}/{c.total} ({c.pct}%)</span>
                          ) : (
                            <span className="text-[#9A6B16]">لسه</span>
                          )}
                        </span>
                      ))}
                    </div>
                    {open && (
                      <div className="space-y-2.5">
                        {open.children.map((c) => (
                          <div key={c.assignment_id} className="rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] p-3 space-y-1.5">
                            <div className="text-sm font-extrabold text-[#1F242B]">
                              {c.avatar} {c.first_name}
                              {c.status === "done" ? ` — ${c.score}/${c.total} (${c.pct}%)` : " — لسه ما حلّش"}
                              {c.attempts_count > 1 ? ` • ${c.attempts_count} محاولات` : ""}
                            </div>
                            {c.wrong && c.wrong.length > 0 ? (
                              <ul className="space-y-1 text-xs font-bold text-[#5C6370]">
                                {c.wrong.map((w) => (
                                  <li key={w.id}>
                                    ❌ {w.prompt} — جاوب: {w.given || "من غير إجابة"} • الصح: <span className="text-[#146B5E]">{w.correct_answer}</span>
                                  </li>
                                ))}
                              </ul>
                            ) : c.status === "done" ? (
                              <div className="text-xs font-bold text-[#146B5E]">كله صح 🎉</div>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </section>

          <Phase2Sections
            classId={cls.id}
            schedules={data.schedules || []}
            competitions={data.competitions || []}
            certificates={data.certificates || []}
            weeklyReport={data.weekly_report}
            students={data.students}
            subjects={subjects}
            bankAvailable={bankAvailable}
            busy={busy}
            act={act}
          />
        </>
      )}

      <Phase3Sections
        schools={data.schools || []}
        selectedClass={cls}
        busy={busy}
        act={act}
        refreshKey={`${cls?.id || ""}:${cls?.school_id || ""}:${(data.schools || []).length}`}
      />
    </div>
    </AppShell>
  );
}

export default function TeacherPage() {
  return (
    <Suspense
      fallback={
        <div className="retro-paper-bg min-h-dvh flex items-center justify-center px-4">
          <div className="max-w-md w-full h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />
        </div>
      }
    >
      <TeacherContent />
    </Suspense>
  );
}
