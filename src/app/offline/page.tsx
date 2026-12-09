import { Ban, CalendarCheck, CheckCircle2, Home, WifiOff, X } from "lucide-react";
import Link from "next/link";

export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <main className="min-h-dvh flex items-center justify-center p-6 bg-[#FAF6EE]">
      <div className="max-w-md w-full tactile-card rounded-3xl p-8 text-center space-y-4">
        <div className="w-16 h-16 mx-auto rounded-3xl bg-[#C44A20]/12 text-[#C44A20] flex items-center justify-center"><WifiOff className="w-8 h-8" aria-hidden="true" /></div>
        <h1 className="text-2xl font-extrabold text-[#1F242B]">مفيش إنترنت دلوقتي</h1>
        <p className="text-sm text-[#5C6370] leading-relaxed">
          الصفحة دي لسه متفتحتش قبل كده على الجهاز ده، فمش محفوظة عندك. اللي فتحته قبل كده
          وانت مسجل دخول تقدر تكمله من غير نت.
        </p>
        <div className="text-right text-sm leading-relaxed space-y-3">
          <div>
            <p className="font-extrabold text-[#1F242B] flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-[#146B5E]" aria-hidden="true" /> بيشتغل أوفلاين</p>
            <ul className="list-disc pr-5 text-[#5C6370]">
              <li>الدروس والكروت والكلمات اللي فتحتها قبل كده على الجهاز ده</li>
              <li>مراجعة النهارده، الكلمات الصعبة، وجدول الضرب</li>
              <li>إجاباتك وتقدمك بيتحفظوا على الجهاز وبيتزامنوا لوحدهم لما النت يرجع</li>
            </ul>
          </div>
          <div>
            <p className="font-extrabold text-[#1F242B] flex items-center gap-1.5"><Ban className="w-4 h-4 text-[#C44A20]" aria-hidden="true" /> محتاج نت</p>
            <ul className="list-disc pr-5 text-[#5C6370]">
              <li>دروس أو كتب أو فيديوهات لسه مفتحتهاش قبل كده</li>
              <li>الذكاء الاصطناعي (شرح، توليد أسئلة أو صوت جديد)</li>
              <li>الامتحانات وإنهاء مراجعة اليوم بنجومها — دول بيتحسبوا على السيرفر</li>
              <li>تسجيل الدخول لأول مرة أو تبديل الطالب</li>
            </ul>
          </div>
          <p className="text-xs text-[#5C6370]">
            ملحوظة: النتائج المستنية المزامنة بتفضل محفوظة على الجهاز ده بس لحد ٧ أيام،
            وبتتمسح لو سجلت خروج أو دخل طالب تاني — فخلي النت يرجع قبل ما تبدّل الحساب.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Link href="/" className="tactile-btn tactile-btn-primary px-5 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-2">
            <Home className="w-4 h-4" aria-hidden="true" /> الصفحة الرئيسية
          </Link>
          <Link href="/daily-review" className="tactile-btn tactile-btn-soft px-5 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-2">
            <CalendarCheck className="w-4 h-4" aria-hidden="true" /> مراجعة النهارده
          </Link>
          <Link href="/times-tables" className="tactile-btn tactile-btn-soft px-5 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-2">
            <X className="w-4 h-4" aria-hidden="true" /> جدول الضرب
          </Link>
        </div>
      </div>
    </main>
  );
}
