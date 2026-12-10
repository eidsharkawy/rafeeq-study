import Link from "next/link";
import { BookOpen } from "lucide-react";
import { LegalFooter } from "./LegalFooter";
import { BackButton } from "./BackButton";

export function LegalDocument({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh px-4 py-10 bg-[#FAF6EE]">
      <div className="w-full max-w-2xl mx-auto space-y-5">
        <BackButton />
        <div className="text-center space-y-2.5">
          <Link
            href="/"
            className="w-16 h-16 rounded-3xl bg-[#C44A20] text-[#FFFDF9] flex items-center justify-center shadow-[0_5px_0_0_#8E3414] mx-auto"
            aria-label="رفيق المذاكرة"
          >
            <BookOpen className="w-8 h-8" />
          </Link>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B] leading-snug">
            {title}
          </h1>
        </div>

        <article className="tactile-card rounded-3xl p-6 sm:p-8 bg-[#FFFDF9] space-y-5 text-sm leading-7 text-[#1F242B]">
          {children}
        </article>

        <div className="text-center space-y-3">
          <LegalFooter />
          <Link
            href="/login"
            className="inline-flex items-center px-4 py-2 rounded-xl bg-[#F2EADB] border border-[#E4D9C8] text-xs font-bold text-[#5C6370] hover:text-[#1F242B] transition-colors"
          >
            العودة لتسجيل الدخول
          </Link>
        </div>
      </div>
    </div>
  );
}
