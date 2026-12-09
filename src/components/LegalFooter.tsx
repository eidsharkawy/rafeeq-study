import Link from "next/link";
import { FileText, ShieldCheck } from "lucide-react";

export function LegalFooter() {
  return (
    <nav
      className="flex items-center justify-center gap-1 text-xs font-semibold text-[#5C6370]"
      aria-label="الصفحات القانونية"
    >
      <Link
        href="/privacy"
        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 hover:text-[#1F242B] hover:underline underline-offset-4 transition-colors"
      >
        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" /> سياسة الخصوصية
      </Link>
      <span className="text-[#E4D9C8]" aria-hidden="true">
        ·
      </span>
      <Link
        href="/terms"
        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 hover:text-[#1F242B] hover:underline underline-offset-4 transition-colors"
      >
        <FileText className="w-3.5 h-3.5" aria-hidden="true" /> شروط الاستخدام
      </Link>
    </nav>
  );
}
