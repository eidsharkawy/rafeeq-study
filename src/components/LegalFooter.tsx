import Link from "next/link";
import { FileText, ShieldCheck } from "lucide-react";

export function LegalFooter() {
  return (
    <nav
      className="flex items-center justify-center gap-1 text-xs font-medium text-[#5C6370]/85"
      aria-label="الصفحات القانونية"
    >
      <Link
        href="/privacy"
        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 hover:text-[#146B5E] hover:underline underline-offset-4 transition-colors"
      >
        <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>سياسة الخصوصية</span>
      </Link>
      <span className="text-[#D8CBB8]" aria-hidden="true">
        ·
      </span>
      <Link
        href="/terms"
        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 hover:text-[#146B5E] hover:underline underline-offset-4 transition-colors"
      >
        <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>شروط الاستخدام</span>
      </Link>
    </nav>
  );
}
