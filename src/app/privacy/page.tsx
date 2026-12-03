import type { Metadata } from "next";
import { LegalDocument } from "@/components/LegalDocument";

export const metadata: Metadata = {
  title: "سياسة الخصوصية | رفيق المذاكرة",
  description:
    "سياسة خصوصية تطبيق رفيق المذاكرة: كيف نستخدم تسجيل الدخول عبر Google، وأين تُحفظ بيانات المذاكرة، وكيف تطلب حذف حسابك.",
};

export default function PrivacyPage() {
  return (
    <LegalDocument title="سياسة الخصوصية - رفيق المذاكرة">
      <p className="text-xs font-bold text-[#5C6370]">آخر تحديث: 3 ديسمبر 2026</p>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold">ما هو التطبيق؟</h2>
        <p>
          رفيق المذاكرة تطبيق تعليمي يساعد الأطفال على المذاكرة — مثل تعلم الإنجليزية والمواد
          الدراسية — تحت إشراف أولياء أمورهم. ولي الأمر يدير حسابات الأبناء والمحتوى الدراسي من
          لوحة التحكم.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold">تسجيل الدخول عبر Google</h2>
        <p>
          عند تسجيل الدخول بحساب Google، نقرأ فقط الاسم والبريد الإلكتروني وصورة الملف الشخصي
          لإنشاء حساب ولي الأمر أو التعرف عليه. لا نطلع على رسائلك أو ملفاتك في Google، ولا
          نستخدم حسابك لأي غرض آخر.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold">البيانات التي نحتفظ بها</h2>
        <p>
          بيانات المذاكرة — مثل تقدم الأبناء، الكلمات، المجلدات والبطاقات — تُحفظ على خادمنا
          الخاص. لا نبيع هذه البيانات ولا نشاركها مع أطراف ثالثة.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold">الذكاء الاصطناعي</h2>
        <p>
          نستخدم خدمة الذكاء الاصطناعي Google Gemini لإنشاء محتوى المذاكرة عند طلبك (مثل استخراج
          الدروس والاختبارات من الكتب أو الصور) وتوليد الصوت عند الحاجة. يُرسل إلى هذه الخدمة
          فقط ما يلزم لإتمام الطلب.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-extrabold">حذف الحساب أو البيانات</h2>
        <p>
          يمكنك طلب حذف حسابك وجميع بياناتك المرتبطة به بمراسلتنا على البريد:{" "}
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
