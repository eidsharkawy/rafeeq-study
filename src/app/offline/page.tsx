import Link from "next/link";

export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <main className="min-h-dvh flex items-center justify-center p-6 bg-[#FAF6EE]">
      <div className="max-w-md w-full tactile-card rounded-3xl p-8 text-center space-y-4">
        <div className="text-5xl">📶</div>
        <h1 className="text-2xl font-extrabold text-[#1F242B]">مفيش إنترنت دلوقتي</h1>
        <p className="text-sm text-[#5C6370] leading-relaxed">
          الصفحة دي لسه متفتحتش قبل كده على الجهاز ده. الدروس والكلمات اللي فتحتها قبل كده تقدر تذاكرها من غير نت.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link href="/" className="tactile-btn tactile-btn-primary px-5 py-2.5 rounded-xl text-sm font-bold">
            الصفحة الرئيسية
          </Link>
          <Link href="/review" className="tactile-btn tactile-btn-soft px-5 py-2.5 rounded-xl text-sm font-bold">
            راجع النهارده
          </Link>
        </div>
      </div>
    </main>
  );
}
