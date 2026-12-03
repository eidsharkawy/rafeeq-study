import type { Metadata, Viewport } from "next";
import { Cairo, Plus_Jakarta_Sans, Readex_Pro } from "next/font/google";
import "./globals.css";
import { AppProvider } from "@/components/AppProvider";

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["600", "700", "800"],
  variable: "--font-cairo",
  display: "swap",
});

const readex = Readex_Pro({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600"],
  variable: "--font-readex",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: "رفيق المذاكرة | تعلم الإنجليزية والمواد الدراسية بذكاء",
  description:
    "تطبيق مذاكرة تفاعلي للأطفال: نطق صوتي للكلمات الإنجليزية، ألعاب حفظ وتثبيت، واستخراج الدروس والاختبارات بالذكاء الاصطناعي من الكتب والصور.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FAF6EE",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`${cairo.variable} ${readex.variable} ${jakarta.variable}`}
    >
      <body className="antialiased selection:bg-[#E05A2B]/20 selection:text-[#1F242B]">
        <AppProvider>{children}</AppProvider>
      </body>
    </html>
  );
}
