import type { Metadata, Viewport } from "next";
import { Cairo, Plus_Jakarta_Sans, Readex_Pro } from "next/font/google";
import "./globals.css";
import { AppProvider } from "@/components/AppProvider";
import { PwaRegister } from "@/components/PwaRegister";
import { BuildUpdateGuard } from "@/components/BuildUpdateGuard";
import dynamic from "next/dynamic";
import { PerfMonitor } from "@/components/PerfMonitor";

// Floating extras load after the page itself, not in the critical bundle.
const InstallPrompt = dynamic(() => import("@/components/InstallPrompt").then((m) => m.InstallPrompt));
const FloatingCompanion = dynamic(() => import("@/components/FloatingCompanion").then((m) => m.FloatingCompanion));
const GuidedTour = dynamic(() => import("@/components/GuidedTour").then((m) => m.GuidedTour));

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
  manifest: "/manifest.webmanifest",
  applicationName: "رفيق المذاكرة",
  appleWebApp: { capable: true, title: "رفيق المذاكرة", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FAF6EE" },
    { media: "(prefers-color-scheme: dark)", color: "#171A1F" },
  ],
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
      <body className="antialiased selection:bg-[#C44A20]/20 selection:text-[#1F242B]">
        <AppProvider>{children}<FloatingCompanion /><GuidedTour /></AppProvider>
        <PwaRegister />
        <BuildUpdateGuard />
        <PerfMonitor />
        <InstallPrompt />
      </body>
    </html>
  );
}
