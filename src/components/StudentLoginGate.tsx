"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Eye,
  EyeOff,
  Gamepad2,
  GraduationCap,
  KeyRound,
  LogIn,
  ShieldCheck,
  Sparkles,
  Star,
  User,
  Volume2,
} from "lucide-react";
import happyFace from "../../assets/رفيق فرحان بالإجابة الصح.webp";
import girlHappyFace from "../../assets/رفيقة فرحانة بالإجابة الصح.webp";
import { useApp } from "./AppProvider";
import { LegalFooter } from "./LegalFooter";
import { PublicShell } from "./PublicShell";
import { shouldShowTeacherEntry } from "@/lib/public-routes";

export function StudentLoginGate() {
  const router = useRouter();
  const pathname = usePathname();
  const { authLoaded, hasConfiguredStudents, teacherClassesEnabled, refreshState } = useApp();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPress = () => {
    pressTimer.current = setTimeout(() => router.push("/parent"), 1200);
  };
  const cancelPress = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/auth/student", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "login",
          username: username.trim(),
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "الاسم أو الرمز السري مش صح، جرّب تاني");
        return;
      }
      setPassword("");
      await refreshState();
      if (pathname?.startsWith("/login")) {
        router.push("/");
      }
    } catch {
      setError("حدث خطأ في الاتصال بالخادم");
    } finally {
      setSubmitting(false);
    }
  };

  const readyToSubmit = Boolean(username.trim() && password && !submitting);

  return (
    <PublicShell
      maxWidth="wide"
      onBrandPointerDown={startPress}
      onBrandPointerUp={cancelPress}
    >
      <div className="grid grid-cols-1 md:grid-cols-12 items-center gap-5 md:gap-8 lg:gap-12">
        {/* Hero / World side: compact strip on phone, warm retro stage on tablet/desktop */}
        <section className="md:col-span-6 space-y-4">
          {/* Mobile compact greeting so the login form stays comfortably above the fold at 390x844 */}
          <div className="md:hidden tactile-card rounded-3xl p-4 bg-[#FFFDF9] relative overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-8 -start-8 w-36 h-36 rounded-full bg-[#146B5E]/10"
            />
            <div className="relative flex items-center gap-3.5">
              <div
                className="relative shrink-0 w-20 h-[86px] flex items-end justify-center select-none touch-none"
                onPointerDown={startPress}
                onPointerUp={cancelPress}
                onPointerLeave={cancelPress}
                onContextMenu={(e) => e.preventDefault()}
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-x-1 bottom-0 h-16 rounded-t-full bg-[#F2EADB] border-2 border-[#E4D9C8]"
                />
                <img
                  src={happyFace.src}
                  alt="رفيق يرحب بك"
                  draggable={false}
                  className="rafiq-pose-point relative z-10 w-[74px] h-auto drop-shadow-xs"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#146B5E]/12 text-[#146B5E] text-xs font-extrabold">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  أهلاً يا بطل!
                </span>
                <h1 className="text-xl font-extrabold text-[#1F242B] leading-snug">
                  ادخل وابدأ مذاكرتك مع رفيق
                </h1>
                <p className="text-xs font-semibold text-[#5C6370] leading-relaxed">
                  اكتب اسمك ورمزك السري عشان تفتح دروسك وألعابك
                </p>
              </div>
            </div>
          </div>

          {/* Tablet / Desktop retro world illustration card */}
          <div className="hidden md:block tactile-card rounded-[32px] p-7 lg:p-9 bg-[#FFFDF9] relative overflow-hidden">
            {/* Soft retro arch backdrop */}
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 w-full h-56 opacity-90"
              viewBox="0 0 520 220"
              preserveAspectRatio="none"
              fill="none"
            >
              <path
                d="M-10 220V125C60 52 175 18 260 18C345 18 460 52 530 125V220H-10Z"
                fill="#F2EADB"
                className="dark-arch-fill"
              />
              <path
                d="M40 220V145C105 88 185 62 260 62C335 62 415 88 480 145V220H40Z"
                fill="#C44A20"
                fillOpacity="0.09"
              />
            </svg>

            <div className="relative z-10 space-y-5">
              <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#146B5E]/12 border border-[#146B5E]/25 text-[#146B5E] text-xs font-extrabold">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>أهلاً يا بطل! رفيق ورفيقة مستنيينك</span>
              </div>

              <div className="space-y-2">
                <h1 className="text-3xl lg:text-4xl font-extrabold text-[#1F242B] leading-tight">
                  أهلاً بيك! ادخل وابدأ مذاكرتك
                </h1>
                <p className="text-sm lg:text-base font-semibold text-[#5C6370] leading-relaxed">
                  دروسك، ألعاب الحفظ السريعة، نطق الكلمات، ونجومك كلها مستنياك جوّه ملفك.
                </p>
              </div>

              {/* Rafiq & Rafiqa greeting stage */}
              <div
                className="relative flex items-end justify-center gap-2 pt-3 pb-1 select-none touch-none"
                onPointerDown={startPress}
                onPointerUp={cancelPress}
                onPointerLeave={cancelPress}
                onContextMenu={(e) => e.preventDefault()}
              >
                <img
                  src={happyFace.src}
                  alt="رفيق يحيّيك بابتسامة"
                  draggable={false}
                  className="rafiq-pose-point w-36 lg:w-44 h-auto drop-shadow-sm"
                />
                <img
                  src={girlHappyFace.src}
                  alt="رفيقة ترحب بك"
                  draggable={false}
                  className="rafiq-idle w-32 lg:w-40 h-auto drop-shadow-sm -ms-4"
                  style={{ animationDelay: "0.7s" }}
                />
              </div>

              {/* Three quiet palette badges (no emoji) */}
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-extrabold text-[#1F242B]">
                  <Volume2 className="w-3.5 h-3.5 text-[#146B5E]" aria-hidden="true" />
                  نطق واضح للكلمات
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-extrabold text-[#1F242B]">
                  <Gamepad2 className="w-3.5 h-3.5 text-[#C44A20]" aria-hidden="true" />
                  ألعاب ومراجعة ذكية
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-extrabold text-[#1F242B]">
                  <Star className="w-3.5 h-3.5 text-[#9A6B16]" aria-hidden="true" />
                  نجوم ومكافآت
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Form side */}
        <section className="md:col-span-6 w-full max-w-md mx-auto md:max-w-none space-y-4">
          {authLoaded && !hasConfiguredStudents && (
            <div className="p-4 rounded-3xl bg-[#E6A817]/15 border border-[#E6A817]/40 text-xs sm:text-sm font-bold text-[#9A6B16] text-center">
              حسابك لسه مش جاهز — اطلب من ولي أمرك يجهّز لك اسمك ورمزك السري.
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="tactile-card rounded-3xl p-5 sm:p-7 space-y-4 bg-[#FFFDF9]"
          >
            <div className="hidden md:block space-y-1 pb-1">
              <h2 className="text-xl font-extrabold text-[#1F242B]">دخول الطالب</h2>
              <p className="text-xs font-semibold text-[#5C6370]">
                اكتب اسمك ورمزك السري عشان تفتح ملفك
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-xs sm:text-sm font-bold text-[#C93B3B] text-center"
              >
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="student-username"
                className="block text-sm font-extrabold text-[#1F242B] mb-1.5"
              >
                اسمك
              </label>
              <div className="relative">
                <User
                  className="w-4 h-4 text-[#5C6370] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="student-username"
                  type="text"
                  dir="auto"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="اكتب اسمك هنا"
                  className="w-full pr-11 pl-4 py-3.5 min-h-[48px] rounded-2xl bg-[#FAF6EE] border-[1.5px] border-[#E4D9C8] text-sm font-bold text-right text-[#1F242B] outline-none placeholder:text-[#6B6358] placeholder:font-semibold focus:border-[#146B5E] focus-visible:ring-2 focus-visible:ring-[#C44A20]/30"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="student-password"
                className="block text-sm font-extrabold text-[#1F242B] mb-1.5"
              >
                رمزك السري
              </label>
              <div className="relative">
                <KeyRound
                  className="w-4 h-4 text-[#5C6370] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="student-password"
                  type={showPassword ? "text" : "password"}
                  dir="auto"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="اكتب رمزك السري"
                  className="w-full pr-11 pl-14 py-3.5 min-h-[48px] rounded-2xl bg-[#FAF6EE] border-[1.5px] border-[#E4D9C8] text-sm font-bold text-right text-[#1F242B] outline-none placeholder:text-[#6B6358] placeholder:font-semibold focus:border-[#146B5E] focus-visible:ring-2 focus-visible:ring-[#C44A20]/30"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute left-1 top-1/2 -translate-y-1/2 w-11 h-11 rounded-xl flex items-center justify-center text-[#5C6370] hover:text-[#1F242B] cursor-pointer"
                  aria-label={showPassword ? "إخفاء الرمز السري" : "إظهار الرمز السري"}
                >
                  {showPassword ? (
                    <EyeOff className="w-5 h-5" aria-hidden="true" />
                  ) : (
                    <Eye className="w-5 h-5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={!readyToSubmit}
              className="w-full tactile-btn tactile-btn-primary min-h-[52px] py-3.5 rounded-2xl text-base font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="w-5 h-5 rtl:-scale-x-100" aria-hidden="true" />
              <span>{submitting ? "جاري تسجيل الدخول..." : "دخول إلى حسابي"}</span>
            </button>
          </form>

          {/* Clear entry hierarchy: Parent (and Teacher when enabled) prominent; legal links quieter below */}
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Link
              href="/parent"
              className="tactile-btn tactile-btn-soft inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-2xl text-xs sm:text-sm font-extrabold text-[#1F242B]"
            >
              <ShieldCheck className="w-4 h-4 text-[#146B5E]" aria-hidden="true" />
              <span>لأولياء الأمور</span>
            </Link>
            {shouldShowTeacherEntry(teacherClassesEnabled) && (
              <Link
                href="/teacher"
                className="tactile-btn tactile-btn-soft inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-2xl text-xs sm:text-sm font-extrabold text-[#1F242B]"
              >
                <GraduationCap className="w-4 h-4 text-[#C44A20]" aria-hidden="true" />
                <span>للمدرسين</span>
              </Link>
            )}
          </div>

          <LegalFooter />
        </section>
      </div>
    </PublicShell>
  );
}
