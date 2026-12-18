"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { DateField } from "@/components/DateField";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Award,
  Ban,
  Building2,
  CheckCircle2,
  ClipboardList,
  Copy,
  GraduationCap,
  Hourglass,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PublicShell } from "@/components/PublicShell";
import { LegalFooter } from "@/components/LegalFooter";
import { ChildAvatarBadge } from "@/components/ChildAvatarBadge";
import { GRADE_OPTIONS } from "@/lib/grades";
import { formatArabicDate } from "@/lib/dates";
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
interface TeacherSchoolMembership {
  status: "none" | "pending" | "approved" | "rejected" | "withdrawn" | "removed" | "left";
  school_id: string | null;
  school_name: string | null;
  role: "coordinator" | "teacher" | null;
  request_id: string | null;
  requested_at: string | null;
  decided_at: string | null;
  ended_at: string | null;
  can_request: boolean;
}
interface Dashboard {
  teacher: { id: string; name: string };
  school_membership?: TeacherSchoolMembership;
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
  const [teacherInfo, setTeacherInfo] = useState<{ id: string; name: string } | null>(null);
  const [membership, setMembership] = useState<TeacherSchoolMembership | null>(null);
  const [data, setData] = useState<Dashboard | null>(null);
  const [gate, setGate] = useState<{ code: string; error: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadSeq, setReloadSeq] = useState(0);

  // School join-request state (when not yet approved in a school)
  const [schoolJoinCode, setSchoolJoinCode] = useState("");
  const [foundSchool, setFoundSchool] = useState<{ id: string; name: string; code: string } | null>(null);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);

  const [selectedClassId, setSelectedClassId] = useState("");
  const [addingClass, setAddingClass] = useState(false);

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

  // The load is split in two: fetchTeacher only talks to the server and
  // returns an outcome; applyTeacherOutcome performs the state updates.
  // Effects call fetch+apply (state lands in promise callbacks), while
  // buttons/actions keep using load() below.
  type TeacherLoadOutcome = {
    gate: { code: string; error: string } | null;
    teacherInfo?: { id: string; name: string } | null;
    membership?: TeacherSchoolMembership | null;
    data?: Dashboard | null;
    selectClassId?: string;
    clearSubjects?: boolean;
    bumpReload?: boolean;
    resetSelection?: boolean;
    options?: { subjects: SubjectOption[]; bankAvailable: boolean; mixedGrades: boolean };
  };

  const fetchTeacher = useCallback(
    async (classIdOverride?: string): Promise<TeacherLoadOutcome> => {
      let base: TeacherLoadOutcome = { gate: null };
      try {
        const schoolRes = await fetch("/api/teacher/school", { cache: "no-store" });
        const schoolJson = await schoolRes.json().catch(() => ({}));
        if (!schoolRes.ok) {
          return {
            gate: { code: String(schoolJson.code || ""), error: String(schoolJson.error || "تعذر التحميل") },
            teacherInfo: null,
            membership: null,
            data: null,
          };
        }
        const tInfo = schoolJson.teacher as { id: string; name: string } | undefined;
        const mState = schoolJson.membership as TeacherSchoolMembership | undefined;
        base = { gate: null, teacherInfo: tInfo || null, membership: mState || null };

        if (!mState || mState.status !== "approved") {
          return { ...base, data: null, selectClassId: "", clearSubjects: true };
        }

        const wanted = classIdOverride ?? selectedClassId;
        const res = await fetch(
          `/api/teacher/class${wanted ? `?class_id=${encodeURIComponent(wanted)}` : ""}`,
          { cache: "no-store" }
        );
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          // Fallback if the previously selected class was archived/removed: reload without class_id.
          let clearedClassId = false;
          if (wanted && res.status === 404) {
            clearedClassId = true;
            const retry = await fetch("/api/teacher/class", { cache: "no-store" });
            const retryJson = await retry.json().catch(() => ({}));
            if (retry.ok) {
              const loaded = (retryJson as Dashboard).class;
              return { ...base, data: retryJson as Dashboard, selectClassId: loaded ? loaded.id : "" };
            }
          }
          if (json.code === "no_approved_school") {
            return { ...base, data: null, ...(clearedClassId ? { selectClassId: "" } : {}) };
          }
          return {
            ...base,
            gate: { code: String(json.code || ""), error: String(json.error || "تعذر التحميل") },
            data: null,
            ...(clearedClassId ? { selectClassId: "" } : {}),
          };
        }
        const loadedClass = (json as Dashboard).class;
        let options: TeacherLoadOutcome["options"];
        if (loadedClass) {
          const optRes = await fetch(`/api/teacher/quiz?class_id=${encodeURIComponent(loadedClass.id)}`, {
            cache: "no-store",
          });
          if (optRes.ok) {
            const opt = await optRes.json();
            options = {
              subjects: Array.isArray(opt.subjects) ? opt.subjects : [],
              bankAvailable: Boolean(opt.bank_available),
              mixedGrades: Boolean(opt.mixed_grades),
            };
          }
        }
        return {
          ...base,
          data: json as Dashboard,
          selectClassId: loadedClass ? loadedClass.id : "",
          bumpReload: true,
          resetSelection: true,
          options,
        };
      } catch {
        return { ...base, gate: { code: "", error: "تعذر الاتصال بالسيرفر" } };
      }
    },
    [selectedClassId]
  );

  const applyTeacherOutcome = useCallback((outcome: TeacherLoadOutcome) => {
    setGate(outcome.gate);
    if (outcome.teacherInfo !== undefined) setTeacherInfo(outcome.teacherInfo);
    if (outcome.membership !== undefined) setMembership(outcome.membership);
    if (outcome.data !== undefined) setData(outcome.data);
    if (outcome.bumpReload) setReloadSeq((n) => n + 1);
    if (outcome.resetSelection) {
      setSelectedMembers(null);
      setOpenQuiz(null);
    }
    if (outcome.selectClassId !== undefined) setSelectedClassId(outcome.selectClassId);
    if (outcome.clearSubjects) setSubjects([]);
    if (outcome.options) {
      setSubjects(outcome.options.subjects);
      setBankAvailable(outcome.options.bankAvailable);
      setMixedGrades(outcome.options.mixedGrades);
    }
    setLoading(false);
  }, []);

  const load = useCallback(
    async (classIdOverride?: string) => {
      setLoading(true);
      applyTeacherOutcome(await fetchTeacher(classIdOverride));
    },
    [fetchTeacher, applyTeacherOutcome]
  );

  const [prevClassKey, setPrevClassKey] = useState(selectedClassId);
  if (prevClassKey !== selectedClassId) {
    setPrevClassKey(selectedClassId);
    setLoading(true);
  }

  useEffect(() => {
    let cancelled = false;
    fetchTeacher().then((outcome) => {
      if (!cancelled) applyTeacherOutcome(outcome);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchTeacher, applyTeacherOutcome]);

  // Default selection: every student in the class (was an effect on data).
  if (data && selectedMembers === null) {
    setSelectedMembers(new Set(data.students.map((s) => s.member_id)));
  }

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

  if (loading && !data && !gate && !membership) {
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

  // Status-driven school membership screen when teacher has NO approved school yet
  if (membership && membership.status !== "approved") {
    const isPending = membership.status === "pending";
    const statusBanner =
      membership.status === "rejected"
        ? {
            tone: "bg-[#C93B3B]/10 border-[#C93B3B]/30 text-[#C93B3B]",
            title: `اترفض طلب انضمامك لمدرسة «${membership.school_name || ""}»`,
            desc: "تقدر تبعت طلب انضمام جديد لنفس المدرسة أو لمدرسة تانية بكودها.",
          }
        : membership.status === "removed"
          ? {
              tone: "bg-[#C93B3B]/10 border-[#C93B3B]/30 text-[#C93B3B]",
              title: `انتهت عضويتك في مدرسة «${membership.school_name || ""}»`,
              desc: "منسق المدرسة أزال عضويتك، وفصولك السابقة في المدرسة اتأرشفت بأمان بدون حذف بيانات الطلاب. تقدر تطلب الانضمام لمدرسة تانية.",
            }
          : membership.status === "left"
            ? {
                tone: "bg-[#9A6B16]/10 border-[#9A6B16]/30 text-[#9A6B16]",
                title: `غادرت مدرسة «${membership.school_name || ""}»`,
                desc: "انتهت صلاحياتك في المدرسة وفصولها السابقة اتأرشفت بأمان. تقدر تطلب الانضمام لمدرسة تانية في أي وقت.",
              }
            : membership.status === "withdrawn"
              ? {
                  tone: "bg-[#2457A7]/10 border-[#2457A7]/30 text-[#2457A7]",
                  title: `سحبت طلب انضمامك لمدرسة «${membership.school_name || ""}»`,
                  desc: "تقدر دلوقتي تبعت طلب انضمام لنفس المدرسة أو لأي مدرسة تانية بكودها.",
                }
              : null;

    const lookupSchool = async () => {
      setBusy("lookup-school");
      setError("");
      setNotice("");
      try {
        const res = await fetch("/api/teacher/school", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "lookup", code: schoolJoinCode }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "تعذر العثور على المدرسة");
        setFoundSchool({ id: json.school.id, name: json.school.name, code: schoolJoinCode });
      } catch (err) {
        setFoundSchool(null);
        setError(err instanceof Error ? err.message : "خطأ");
      } finally {
        setBusy("");
      }
    };

    return (
      <AppShell variant="parent">
        <div className="max-w-2xl mx-auto space-y-5 pb-6 min-w-0">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B] flex items-center gap-2.5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#146B5E]/12 text-[#146B5E]">
                  <GraduationCap className="h-6 w-6" aria-hidden="true" />
                </span>
                <span>للمدرسين</span>
              </h1>
              <p className="text-sm font-bold text-[#5C6370] mt-1 break-words">
                أهلاً {teacherInfo?.name || "أستاذ"} — لازم تكون عضو معتمد في مدرسة واحدة عشان تفتحلك الفصول
                والكويزات والمتابعة.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => load()}
                className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" /> تحديث
              </button>
              <button
                type="button"
                onClick={logout}
                className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px]"
              >
                <LogOut className="w-3.5 h-3.5 rtl:-scale-x-100" aria-hidden="true" /> خروج
              </button>
            </div>
          </header>

          {error && (
            <div className="p-3.5 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-sm font-bold text-[#C93B3B]" role="alert">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-3.5 rounded-2xl bg-[#146B5E]/10 border border-[#146B5E]/30 text-sm font-bold text-[#146B5E]">
              {notice}
            </div>
          )}

          {isPending ? (
            <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-4">
              <div className="flex items-start gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#9A6B16]/15 text-[#9A6B16]">
                  <Hourglass className="w-6 h-6" aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <span className="inline-block px-2.5 py-1 rounded-full bg-[#9A6B16]/15 text-[#9A6B16] text-xs font-extrabold">
                    طلبك قيد المراجعة
                  </span>
                  <h2 className="text-xl font-extrabold text-[#1F242B] break-words">
                    🏫 {membership.school_name || "المدرسة"}
                  </h2>
                  {membership.requested_at && (
                    <p className="text-xs font-bold text-[#5C6370]">
                      تاريخ إرسال الطلب:{" "}
                      <time dateTime={membership.requested_at}>
                        <bdi dir="rtl" className="inline-block tabular-nums">
                          {formatArabicDate(membership.requested_at)}
                        </bdi>
                      </time>
                    </p>
                  )}
                </div>
              </div>
              <p className="text-sm font-bold text-[#5C6370] leading-relaxed">
                طلب انضمامك وصل لمنسق المدرسة ولسه مستني موافقته. أول ما يوافق هتقدر تعمل فصولك وتستخدم
                الكويزات والمتابعة والتقارير فوراً. ما تقدرش تبعت طلب لمدرسة تانية طول ما الطلب ده قيد المراجعة.
              </p>
              {!confirmWithdraw ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => load()}
                    className="tactile-btn tactile-btn-soft px-4 py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px]"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> تحديث الحالة
                  </button>
                  <button
                    type="button"
                    disabled={busy === "withdraw-request"}
                    onClick={() => setConfirmWithdraw(true)}
                    className="px-4 py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px] bg-[#C93B3B]/10 text-[#C93B3B] disabled:opacity-50"
                  >
                    سحب الطلب
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/25 p-4 space-y-3">
                  <p className="text-xs font-bold text-[#1F242B]">
                    متأكد إنك عايز تسحب طلبك لمدرسة «{membership.school_name}»؟ بعد السحب هتقدر تطلب الانضمام
                    لمدرسة تانية.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy === "withdraw-request"}
                      onClick={() =>
                        act(
                          "withdraw-request",
                          () =>
                            fetch("/api/teacher/school", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ action: "withdraw" }),
                            }),
                          "تم سحب طلب الانضمام"
                        ).then(() => setConfirmWithdraw(false))
                      }
                      className="px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px] bg-[#C93B3B] text-[#FFFDF9] disabled:opacity-50"
                    >
                      تأكيد سحب الطلب
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmWithdraw(false)}
                      className="tactile-btn tactile-btn-soft px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px]"
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              )}
            </section>
          ) : (
            <>
              {statusBanner && (
                <div className={`p-4 rounded-2xl border space-y-1 ${statusBanner.tone}`}>
                  <div className="font-extrabold text-sm flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{statusBanner.title}</span>
                  </div>
                  <p className="text-xs font-bold leading-relaxed">{statusBanner.desc}</p>
                </div>
              )}

              <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#2457A7]/12 text-[#2457A7]">
                    <Building2 className="w-6 h-6" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-lg font-extrabold text-[#1F242B]">
                      {membership.status === "none" ? "انضم لمدرستك الأول" : "اطلب الانضمام لمدرسة"}
                    </h2>
                    <p className="text-xs font-bold text-[#5C6370] mt-0.5 leading-relaxed">
                      كل مدرس بينضم لمدرسة واحدة بس. ادخل كود المدرسة اللي أخدته من منسقها عشان تلاقيها وتبعت
                      طلب انضمام — العضوية بتتفعّل بعد موافقة منسق المدرسة.
                    </p>
                  </div>
                </div>

                {!foundSchool ? (
                  <div className="space-y-3">
                    <div>
                      <label className={labelCls} htmlFor="school-join-code">كود المدرسة (6 حروف أو أرقام)</label>
                      <input
                        id="school-join-code"
                        className={`${inputCls} text-center tracking-[0.2em] text-base`}
                        dir="ltr"
                        value={schoolJoinCode}
                        onChange={(e) =>
                          setSchoolJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))
                        }
                        placeholder="ABC234"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busy === "lookup-school" || schoolJoinCode.length !== 6}
                      onClick={lookupSchool}
                      className="tactile-btn tactile-btn-primary w-full sm:w-auto px-5 py-3 rounded-2xl text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 min-h-[48px]"
                    >
                      <Search className="w-4 h-4" aria-hidden="true" /> البحث عن المدرسة
                    </button>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[#FAF6EE] border border-[#146B5E]/35 p-4 space-y-3">
                    <div>
                      <div className="text-xs font-bold text-[#5C6370]">تم العثور على المدرسة:</div>
                      <div className="text-lg font-extrabold text-[#1F242B] break-words mt-0.5">
                        🏫 {foundSchool.name}
                      </div>
                    </div>
                    <p className="text-xs font-bold text-[#5C6370] leading-relaxed">
                      إرسال الطلب مش بيدخّلك المدرسة فوراً — لازم منسق المدرسة يوافق على طلبك الأول.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy === "request-school"}
                        onClick={() =>
                          act(
                            "request-school",
                            () =>
                              fetch("/api/teacher/school", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ action: "request_join", code: foundSchool.code }),
                              }),
                            `تم إرسال طلب الانضمام لمدرسة «${foundSchool.name}»`
                          ).then((json) => {
                            if (json) {
                              setFoundSchool(null);
                              setSchoolJoinCode("");
                            }
                          })
                        }
                        className="tactile-btn tactile-btn-primary px-5 py-3 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 min-h-[48px]"
                      >
                        <Send className="w-4 h-4" aria-hidden="true" /> إرسال طلب الانضمام
                      </button>
                      <button
                        type="button"
                        onClick={() => setFoundSchool(null)}
                        className="tactile-btn tactile-btn-soft px-4 py-3 rounded-2xl text-xs font-extrabold cursor-pointer min-h-[48px]"
                      >
                        تغيير الكود
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Informational note: schools are created by platform admin only */}
              <section className="tactile-card rounded-3xl p-5 space-y-2">
                <h2 className="text-base font-extrabold text-[#1F242B]">كيف تنضم لمدرستك؟</h2>
                <p className="text-xs font-bold text-[#5C6370] leading-relaxed">
                  إنشاء المدارس وتعيين منسقيها بيتم من إدارة منصة رفيق فقط. ادخل كود المدرسة اللي أخدته من منسق
                  مدرستك بالأعلى عشان تبعت طلب انضمام، ولو أنت مدير أو منسق مدرسة جديدة تواصل مع إدارة المنصة
                  لإنشاء المدرسة وتعيينك منسقاً لها.
                </p>
              </section>
            </>
          )}
        </div>
      </AppShell>
    );
  }

  if (!data) return null;
  const cls = data.class;
  const activeSchool = data.schools[0] || null;
  const subject = subjects.find((s) => s.id === subjectId);

  return (
    <AppShell variant="parent">
    <div className="max-w-4xl mx-auto space-y-5 pb-6 min-w-0">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B] flex items-center gap-2.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#146B5E]/12 text-[#146B5E]">
              <GraduationCap className="h-6 w-6" aria-hidden="true" />
            </span>
            <span>فصول المدرس</span>
          </h1>
          <div className="flex flex-wrap items-center gap-2 mt-1.5">
            <p className="text-sm font-bold text-[#5C6370]">
              أهلاً {data.teacher.name}
            </p>
            {activeSchool && (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#146B5E]/12 text-[#146B5E] text-xs font-extrabold">
                <Building2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="break-words">{activeSchool.name}</span>
                {activeSchool.role === "coordinator" && <span>• منسق</span>}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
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
          {activeSchool && (
            <div className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] px-4 py-2.5 text-xs font-bold text-[#5C6370]">
              المدرسة: <span className="font-extrabold text-[#1F242B]">🏫 {activeSchool.name}</span> (يُربط الفصل بمدرستك تلقائياً)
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
                      school_id: activeSchool?.id || null,
                    }),
                  }),
                "اتعمل فصلك 🎉 ادي كود الانضمام لطلابك",
                (json) => (json.class as { id?: string } | undefined)?.id
              ).then((json) => {
                if (json) {
                  setAddingClass(false);
                  setClassName("");
                  setClassSubject("");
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
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={labelCls} htmlFor="quiz-bank">أسئلة من البنك</label>
                    <input id="quiz-bank" type="number" min={0} max={50} className={inputCls} value={bankCount} disabled={!subjectId}
                      onChange={(e) => setBankCount(Math.max(0, Math.min(50, Number(e.target.value) || 0)))} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="quiz-due">موعد التسليم</label>
                    <DateField testId="quiz-due" value={dueDate} onChange={setDueDate} yearFrom={2025} yearTo={2028} selectClassName={inputCls} />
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
        refreshKey={`${reloadSeq}:${cls?.id || ""}:${activeSchool?.id || ""}`}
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
