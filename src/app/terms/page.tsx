import type { Metadata } from "next";
import { LegalDocument } from "@/components/LegalDocument";

export const metadata: Metadata = {
  title: "شروط الاستخدام | رفيق المذاكرة",
  description: "شروط استخدام تطبيق رفيق المذاكرة، الأداة التعليمية لإشراف ولي الأمر على مذاكرة الأبناء.",
};

export default function TermsPage() {
  return (
    <LegalDocument title="شروط الاستخدام - رفيق المذاكرة">
      <p className="text-xs font-bold text-[#5C6370]">آخر تحديث: 3 ديسمبر 2026</p>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold">الغرض من الخدمة</h2>
        <p>
          رفيق المذاكرة أداة تعليمية لمساعدة الأطفال على المذاكرة بإشراف ولي الأمر. استخدامك
          للتطبيق يعني موافقتك على هذه الشروط وعلى{" "}
          <a href="/privacy" className="font-bold text-[#2457A7] underline underline-offset-4">
            سياسة الخصوصية
          </a>
          .
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold">الحسابات والمسؤولية</h2>
        <p>
          ولي الأمر مسؤول عن حسابه وعن حسابات الأبناء المرتبطين به، وعن المحتوى الذي يضيفه.
          يُرجى الحفاظ على سرية بيانات الدخول وعدم مشاركتها مع غير المخوّلين.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold">الاستخدام المقبول</h2>
        <p>
          يُستخدم التطبيق للأغراض التعليمية فقط. يُمنع إساءة الاستخدام أو محاولة الوصول غير
          المصرح به إلى حسابات أو بيانات الآخرين.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold">توفر الخدمة</h2>
        <p>
          نسعى لإبقاء الخدمة متاحة، لكن قد تتوقف مؤقتاً للصيانة أو لأسباب خارجة عن إرادتنا، مثل
          انقطاع خدمات Google أو الذكاء الاصطناعي.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold">التواصل</h2>
        <p>
          لأي استفسار أو طلب متعلق بالحساب، راسلنا على:{" "}
          <a
            href="mailto:contact@example.invalid"
            className="font-bold text-[#2457A7] underline underline-offset-4"
            dir="ltr"
          >
            contact@example.invalid
          </a>
        </p>
      </section>
    </LegalDocument>
  );
}
