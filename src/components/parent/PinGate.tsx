"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  ChevronDown,
  ChevronUp,
  FolderTree,
  GraduationCap,
  Hourglass,
  KeyRound,
  Lock,
  LogIn,
  ShieldCheck,
  Users,
} from "lucide-react";
import happyFace from "../../../assets/رفيق فرحان بالإجابة الصح.webp";
import { useApp } from "../AppProvider";
import { LegalFooter } from "../LegalFooter";
import { PublicShell } from "../PublicShell";
import { shouldShowTeacherEntry } from "@/lib/public-routes";

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  account_disabled: "تم تعطيل هذا الحساب مؤقتاً. تواصل مع إدارة التطبيق.",
  google_not_configured:
    "تسجيل الدخول عبر Google غير مفعّل بعد على السيرفر (أضف GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET في ملف .env).",
  oauth_failed: "تعذر إتمام تسجيل الدخول عبر Google. حاول مرة أخرى.",
  pending_approval: "حسابك في انتظار الموافقة.",
};

export function PinGate({ onUnlocked }: { onUnlocked: () => void }) {
  const { settings, teacherClassesEnabled, refreshState } = useApp();
  const searchParams = useSearchParams();
  const authErrorCode = (searchParams.get("authError") || "").trim();
  const authErrorBanner = AUTH_ERROR_MESSAGES[authErrorCode] || "";

  const [showPinSection, setShowPinSection] = useState(!settings.googleAuthConfigured);
  const [mode, setMode] = useState<"login" | "setup">(
    settings.pinConfigured ? "login" : "setup"
  );
  const [pin, setPin] = useState("");
  const [childName, setChildName] = useState(settings.childName || "بطل المذاكرة");
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/parent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", pin }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "الرقم السري غير صحيح");
      await refreshState();
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في تسجيل الدخول");
    } finally {
      setLoading(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/parent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "setup",
          newPin: pin,
          childName,
          geminiApiKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر حفظ الإعداد الأولي");
      await refreshState();
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ");
    } finally {
      setLoading(false);
    }
  };

  if (authErrorCode === "pending_approval") {
    return (
      <PublicShell maxWidth="reading" backHref="/login" backLabel="دخول الطالب">
        <div className="max-w-md mx-auto w-full space-y-5">
          <div className="tactile-card rounded-3xl p-6 sm:p-8 space-y-5 text-center bg-[#FFFDF9]">
            <div className="w-16 h-16 rounded-2xl bg-[#9A6B16] text-[#FFFDF9] flex items-center justify-center mx-auto shadow-[0_4px_0_0_#6E4C0F]">
              <Hourglass className="w-8 h-8" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-extrabold text-[#1F242B]">حسابك في انتظار الموافقة</h1>
            <p className="text-sm text-[#5C6370] leading-loose">
              شكراً لتسجيلك في رفيق المذاكرة! تم استلام طلبك بنجاح، وسيتم تفعيل حسابك بعد مراجعته.
              جرّب تسجيل الدخول مرة أخرى لاحقاً.
            </p>
            <Link
              href="/parent"
              className="tactile-btn tactile-btn-soft inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-bold"
            >
              <ArrowRight className="w-4 h-4 text-[#C44A20]" aria-hidden="true" /> الرجوع لصفحة الدخول
            </Link>
          </div>
          <LegalFooter />
        </div>
      </PublicShell>
    );
  }

  return (
    <PublicShell maxWidth="wide" backHref="/login" backLabel="دخول الطالب">
      <div className="grid grid-cols-1 md:grid-cols-12 items-center gap-5 md:gap-8 lg:gap-12">
        {/* Hero / Parent world side */}
        <section className="md:col-span-6 space-y-4">
          {/* Compact mobile header */}
          <div className="md:hidden tactile-card rounded-3xl p-4 bg-[#FFFDF9]">
            <div className="flex items-center gap-3.5">
              <div className="w-14 h-14 rounded-2xl bg-[#146B5E] text-[#FFFDF9] shadow-[0_4px_0_0_#0E4E44] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-7 h-7" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <h1 className="text-xl font-extrabold text-[#1F242B]">دخول أولياء الأمور</h1>
                <p className="text-xs font-semibold text-[#5C6370] leading-relaxed">
                  إدارة ملفات أبنائك ومجلدات المذاكرة والتقارير بأمان
                </p>
              </div>
            </div>
          </div>

          {/* Tablet / Desktop parent split-hero card */}
          <div className="hidden md:block tactile-card rounded-[32px] p-7 lg:p-9 bg-[#FFFDF9] relative overflow-hidden">
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 w-full h-52 opacity-90"
              viewBox="0 0 520 200"
              preserveAspectRatio="none"
              fill="none"
            >
              <path
                d="M-10 200V110C75 44 175 18 260 18C345 18 445 44 530 110V200H-10Z"
                fill="#F2EADB"
                className="dark-arch-fill"
              />
              <path
                d="M55 200V132C125 82 195 62 260 62C325 62 395 82 465 132V200H55Z"
                fill="#146B5E"
                fillOpacity="0.1"
              />
            </svg>

            <div className="relative z-10 space-y-5">
              <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#146B5E]/12 border border-[#146B5E]/25 text-[#146B5E] text-xs font-extrabold">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>منطقة الأهل — آمنة ومنفصلة</span>
              </div>

              <div className="space-y-2">
                <h1 className="text-3xl lg:text-4xl font-extrabold text-[#1F242B] leading-tight">
                  دخول أولياء الأمور
                </h1>
                <p className="text-sm lg:text-base font-semibold text-[#5C6370] leading-relaxed">
                  نظّم ملف كل طفل بشكل مستقل، ارفع الكتب والصور لتوليد الدروس، وتابع التقدم الأسبوعي بوضوح.
                </p>
              </div>

              <div className="flex items-center gap-5 pt-2">
                <img
                  src={happyFace.src}
                  alt="رفيق المذاكرة"
                  draggable={false}
                  className="rafiq-pose-encourage w-28 lg:w-32 h-auto shrink-0 drop-shadow-sm"
                />
                <ul className="space-y-2.5 text-xs sm:text-sm font-bold text-[#1F242B]">
                  <li className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-[#146B5E] inline-flex items-center justify-center shrink-0">
                      <Users className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span>ملف وحساب مستقل لكل ابن</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-[#C44A20] inline-flex items-center justify-center shrink-0">
                      <FolderTree className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span>مكتبة ومجلدات منظمة حسب الصف</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-[#9A6B16] inline-flex items-center justify-center shrink-0">
                      <BarChart3 className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span>تقارير أسبوعية ونقاط القوة والضعف</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Form side */}
        <section className="md:col-span-6 w-full max-w-md mx-auto md:max-w-none space-y-4">
          <div className="tactile-card rounded-3xl p-5 sm:p-7 space-y-5 bg-[#FFFDF9]">
            <div className="hidden md:flex items-center gap-3 pb-1">
              <span className="w-11 h-11 rounded-2xl bg-[#146B5E]/12 text-[#146B5E] flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-lg font-extrabold text-[#1F242B]">تسجيل دخول ولي الأمر</h2>
                <p className="text-xs font-semibold text-[#5C6370]">
                  سجّل بحساب Google أو بالرقم السري
                </p>
              </div>
            </div>

            {authErrorBanner && (
              <div
                role="alert"
                className="p-3.5 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-xs font-bold text-[#C93B3B] flex items-start gap-2 leading-relaxed"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{authErrorBanner}</span>
              </div>
            )}

            {/* Primary Google Sign-in */}
            <div className="space-y-2.5">
              <a
                href="/api/auth/google/start"
                className="retro-google-btn w-full min-h-[52px] py-3.5 px-5 rounded-2xl bg-[#FFFDF9] border-2 border-[#1F242B] shadow-[0_4px_0_0_#1F242B] hover:translate-y-[1px] hover:shadow-[0_3px_0_0_#1F242B] active:translate-y-[3px] active:shadow-none transition-all font-extrabold text-sm sm:text-base text-[#1F242B] flex items-center justify-center gap-3"
              >
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
                  />
                  <path
                    fill="#34A853"
                    d="M3.7 7.6l3.2 2.3C7.8 7.8 9.7 6.5 12 6.5c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 8.3 2.5 5.1 4.6 3.7 7.6z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M12 21.5c2.5 0 4.7-.8 6.3-2.3l-2.9-2.4c-.8.6-1.9 1-3.4 1-3.9 0-5.2-2.6-5.5-3.9l-3.2 2.4c1.4 3 4.6 5.2 8.7 5.2z"
                  />
                  <path
                    fill="#4285F4"
                    d="M21.1 12.3c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.4-1.1 2.4-2.1 3l2.9 2.4c1.8-1.7 2.8-4.2 2.8-7.7z"
                  />
                </svg>
                <span>الدخول بحساب Google</span>
              </a>

              {!settings.googleAuthConfigured && (
                <p className="text-[11px] text-[#9A6B16] text-center font-semibold">
                  ملاحظة: لتفعيل زر Google أضف بيانات Google OAuth في ملف `.env`.
                </p>
              )}
            </div>

            {/* Divider */}
            <div className="relative flex items-center justify-center py-0.5">
              <div className="border-t border-[#E4D9C8] w-full" />
              <span className="px-3 bg-[#FFFDF9] text-xs font-bold text-[#5C6370] shrink-0">
                أو
              </span>
              <div className="border-t border-[#E4D9C8] w-full" />
            </div>

            {/* Owner Fallback PIN Toggle */}
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setShowPinSection((v) => !v)}
                aria-expanded={showPinSection}
                className="w-full px-4 py-2.5 min-h-[46px] rounded-2xl bg-[#FAF6EE] border-[1.5px] border-[#E4D9C8] text-xs sm:text-sm font-extrabold text-[#1F242B] flex items-center justify-between cursor-pointer hover:border-[#146B5E]"
              >
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#146B5E]" aria-hidden="true" />
                  <span>الدخول برقم سري</span>
                </span>
                {showPinSection ? (
                  <ChevronUp className="w-4 h-4 text-[#5C6370]" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#5C6370]" aria-hidden="true" />
                )}
              </button>

              {showPinSection && (
                <div className="space-y-4 pt-1">
                  {!settings.pinConfigured && (
                    <div className="flex bg-[#F2EADB] p-1 rounded-xl border border-[#E4D9C8]">
                      <button
                        type="button"
                        onClick={() => {
                          setMode("setup");
                          setError("");
                        }}
                        aria-pressed={mode === "setup"}
                        className={`flex-1 py-2 min-h-[44px] rounded-lg text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                          mode === "setup" ? "bg-[#FFFDF9] text-[#1F242B] shadow-xs" : "text-[#5C6370]"
                        }`}
                      >
                        <KeyRound className="w-3.5 h-3.5" aria-hidden="true" /> إعداد رقم سري جديد
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMode("login");
                          setError("");
                        }}
                        aria-pressed={mode === "login"}
                        className={`flex-1 py-2 min-h-[44px] rounded-lg text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                          mode === "login" ? "bg-[#FFFDF9] text-[#1F242B] shadow-xs" : "text-[#5C6370]"
                        }`}
                      >
                        <LogIn className="w-3.5 h-3.5 rtl:-scale-x-100" aria-hidden="true" /> دخول برقم سري
                      </button>
                    </div>
                  )}

                  {mode === "setup" && !settings.pinConfigured ? (
                    <form onSubmit={handleSetup} className="space-y-3.5">
                      <div>
                        <label
                          htmlFor="setup-child-name"
                          className="block text-xs font-extrabold text-[#1F242B] mb-1.5"
                        >
                          اسم الطفل
                        </label>
                        <input
                          id="setup-child-name"
                          type="text"
                          required
                          value={childName}
                          onChange={(e) => setChildName(e.target.value)}
                          className="w-full px-4 py-3 min-h-[48px] rounded-2xl bg-[#FAF6EE] border-[1.5px] border-[#E4D9C8] focus:border-[#146B5E] outline-none text-sm font-bold text-[#1F242B]"
                          placeholder="مثال: آدم"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="setup-pin"
                          className="block text-xs font-extrabold text-[#1F242B] mb-1.5"
                        >
                          الرقم السري (4 إلى 10 أرقام)
                        </label>
                        <div className="relative">
                          <KeyRound
                            className="w-4 h-4 text-[#5C6370] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden="true"
                          />
                          <input
                            id="setup-pin"
                            type="password"
                            inputMode="numeric"
                            pattern="\d{4,10}"
                            required
                            value={pin}
                            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 10))}
                            className="w-full pr-11 pl-4 py-3 min-h-[48px] rounded-2xl bg-[#FAF6EE] border-[1.5px] border-[#E4D9C8] focus:border-[#146B5E] outline-none text-right text-lg tracking-[0.25em] font-bold text-[#1F242B] placeholder:tracking-normal placeholder:text-sm placeholder:font-semibold placeholder:text-[#6B6358]"
                            placeholder="اكتب الرقم السري"
                            dir="auto"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="setup-gemini-key"
                          className="block text-xs font-extrabold text-[#1F242B] mb-1.5"
                        >
                          مفتاح Google Gemini API (اختياري الآن)
                        </label>
                        <input
                          id="setup-gemini-key"
                          type="password"
                          value={geminiApiKey}
                          onChange={(e) => setGeminiApiKey(e.target.value)}
                          className="w-full px-4 py-3 min-h-[48px] rounded-2xl bg-[#FAF6EE] border-[1.5px] border-[#E4D9C8] focus:border-[#146B5E] outline-none text-sm font-mono text-[#1F242B]"
                          placeholder="AIza..."
                          dir="ltr"
                        />
                      </div>

                      {error && (
                        <div role="alert" className="text-xs font-bold text-[#C93B3B] text-center">
                          {error}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full tactile-btn tactile-btn-primary min-h-[48px] py-3 rounded-2xl font-extrabold text-sm cursor-pointer"
                      >
                        {loading ? "جاري الحفظ..." : "حفظ والدخول للوحة التحكم"}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleLogin} className="space-y-3.5">
                      <div>
                        <label
                          htmlFor="parent-pin"
                          className="block text-xs font-extrabold text-[#1F242B] mb-1.5"
                        >
                          الرقم السري
                        </label>
                        <div className="relative">
                          <KeyRound
                            className="w-4 h-4 text-[#5C6370] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden="true"
                          />
                          <input
                            id="parent-pin"
                            type="password"
                            inputMode="numeric"
                            required
                            value={pin}
                            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 10))}
                            className="w-full pr-11 pl-4 py-3 min-h-[48px] rounded-2xl bg-[#FAF6EE] border-[1.5px] border-[#E4D9C8] focus:border-[#146B5E] outline-none text-right text-lg tracking-[0.25em] font-bold text-[#1F242B] placeholder:tracking-normal placeholder:text-sm placeholder:font-semibold placeholder:text-[#6B6358]"
                            placeholder="اكتب الرقم السري"
                            dir="auto"
                          />
                        </div>
                      </div>

                      {error && (
                        <div role="alert" className="text-xs font-bold text-[#C93B3B] text-center">
                          {error}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={loading || pin.length < 4}
                        className="w-full tactile-btn tactile-btn-primary min-h-[48px] py-3 rounded-2xl font-extrabold text-sm cursor-pointer"
                      >
                        {loading ? "جاري التحقق..." : "دخول"}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          </div>

          {shouldShowTeacherEntry(teacherClassesEnabled) && (
            <div className="flex justify-center">
              <Link
                href="/teacher"
                className="tactile-btn tactile-btn-soft inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-2xl text-xs sm:text-sm font-extrabold text-[#1F242B]"
              >
                <GraduationCap className="w-4 h-4 text-[#C44A20]" aria-hidden="true" />
                <span>للمدرسين</span>
              </Link>
            </div>
          )}

          <LegalFooter />
        </section>
      </div>
    </PublicShell>
  );
}
