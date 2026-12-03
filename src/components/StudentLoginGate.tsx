"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AlertTriangle, BookOpen, Eye, EyeOff, GraduationCap, KeyRound, Lock, LogIn, User } from "lucide-react";
import { useApp } from "./AppProvider";
import { LegalFooter } from "./LegalFooter";

export function StudentLoginGate() {
  const router = useRouter();
  const pathname = usePathname();
  const { authLoaded, hasConfiguredStudents, refreshState } = useApp();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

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
        setError(data.error || "اسم المستخدم أو كلمة المرور غير صحيحة");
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

  return (
    <div className="min-h-dvh flex items-center justify-center px-4 py-10 bg-[#FAF6EE]">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-2.5">
          <div className="w-16 h-16 rounded-3xl bg-[#C44A20] text-[#FFFDF9] flex items-center justify-center shadow-[0_5px_0_0_#8E3414] mx-auto">
            <BookOpen className="w-8 h-8" />
          </div>
          <div className="text-sm font-extrabold text-[#C44A20] tracking-wide">رفيق المذاكرة</div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">
            أهلاً بيك! ادخل وابدأ مذاكرتك
          </h1>
          <p className="text-sm text-[#5C6370] text-balance max-w-sm mx-auto">
            اكتب اسمك والرمز السري عشان تفتح ملفك ومواد مذاكرتك
          </p>
        </div>

        {/* Who is signing in? */}
        <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-[#F2EADB] border border-[#E4D9C8]" aria-label="نوع الحساب">
          <span
            aria-current="true"
            className="min-h-[48px] rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] shadow-sm flex items-center justify-center gap-2 text-sm font-extrabold text-[#1F242B]"
          >
            <GraduationCap className="w-5 h-5 text-[#146B5E]" />
            <span>أنا طالب</span>
          </span>
          <Link
            href="/parent"
            className="min-h-[48px] rounded-xl flex items-center justify-center gap-2 text-sm font-bold text-[#5C6370] hover:text-[#1F242B] hover:bg-[#FFFDF9]/60 transition-colors"
          >
            <Lock className="w-4 h-4" />
            <span>أنا ولي أمر</span>
          </Link>
        </div>

        {authLoaded && !hasConfiguredStudents && (
          <div className="p-4 rounded-3xl bg-[#E6A817]/15 border border-[#E6A817]/40 space-y-2.5 text-xs sm:text-sm text-[#1F242B]">
            <div className="flex items-start gap-2 font-bold text-[#9A6B16]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                لم يتم إنشاء اسم مستخدم وكلمة مرور للطلاب بعد — افتح لوحة ولي الأمر لتعيين حساب دخول
                لكل طالب.
              </span>
            </div>
            <Link
              href="/parent?tab=children"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-[#1F242B] text-[#FFFDF9] text-xs font-extrabold"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>فتح لوحة ولي الأمر الآن</span>
            </Link>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="tactile-card rounded-3xl p-6 sm:p-7 space-y-4 bg-[#FFFDF9]"
        >
          {error && (
            <div className="p-3 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-xs font-bold text-[#C93B3B] text-center">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#1F242B] mb-1.5">
              اسمك (اسم المستخدم)
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#5C6370] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                dir="ltr"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="اكتب اسمك هنا"
                className="w-full pr-10 pl-4 py-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold text-left outline-none placeholder:text-[#6B6358] placeholder:font-semibold focus:border-[#2457A7] focus-visible:ring-2 focus-visible:ring-[#2457A7]/30"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#1F242B] mb-1.5">
              الرمز السري (كلمة المرور)
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#5C6370] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showPassword ? "text" : "password"}
                dir="ltr"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="اكتب الرمز السري"
                className="w-full pr-10 pl-14 py-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold text-left outline-none placeholder:text-[#6B6358] placeholder:font-semibold focus:border-[#2457A7] focus-visible:ring-2 focus-visible:ring-[#2457A7]/30"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute left-1 top-1/2 -translate-y-1/2 w-11 h-11 rounded-xl flex items-center justify-center text-[#5C6370] hover:text-[#1F242B] cursor-pointer"
                aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
              >
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || !username.trim() || !password}
            className="w-full tactile-btn tactile-btn-primary min-h-[48px] py-3.5 rounded-2xl text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <LogIn className="w-4 h-4 rtl:-scale-x-100" />
            <span>{submitting ? "جاري تسجيل الدخول..." : "دخول إلى حسابي"}</span>
          </button>
        </form>

        <LegalFooter />
      </div>
    </div>
  );
}
