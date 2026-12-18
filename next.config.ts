import type { NextConfig } from "next";

// One build identity shared by the server (.next/BUILD_ID, read back by
// /api/version) and the client bundle (NEXT_PUBLIC_BUILD_ID, checked by
// BuildUpdateGuard). Deploys may pin it via RAFIQ_BUILD_ID; otherwise a
// per-build timestamp still makes every deploy distinct, so an open or
// restored tab can always tell it is running an older build.
const BUILD_ID = process.env.RAFIQ_BUILD_ID || `b${Date.now()}`;

const nextConfig: NextConfig = {
  generateBuildId: async () => BUILD_ID,
  env: { NEXT_PUBLIC_BUILD_ID: BUILD_ID },
  experimental: { optimizePackageImports: ["lucide-react"] },
  output: "standalone",
  serverExternalPackages: ["node:sqlite", "@napi-rs/canvas", "pdfjs-dist"],
  // Bundled Arabic/Latin fonts used to render "فيديو شرح" slides on the server
  outputFileTracingIncludes: {
    "/api/ai/generate-video": ["./assets/fonts/**/*"],
    // Homework: Arabic font for typed answers in exports; pdf.js (pure JS) renders book pages
    "/api/homework/[id]/export": ["./assets/fonts/**/*"],
    "/api/homework/[id]/check": ["./assets/fonts/**/*"],
    "/api/homework": ["./node_modules/pdfjs-dist/legacy/build/pdf.mjs", "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
    "/api/books": ["./node_modules/pdfjs-dist/legacy/build/pdf.mjs", "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
    "/api/books/[id]/page/[n]": ["./node_modules/pdfjs-dist/legacy/build/pdf.mjs", "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
  },
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          {
            // Report-Only first (audit B9): observe violations without
            // breaking the app; tighten to enforcing CSP after a clean
            // observation window.
            key: "Content-Security-Policy-Report-Only",
            value:
              "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: https:; font-src 'self' data:; connect-src 'self' https:; frame-ancestors 'self'; base-uri 'self'",
          },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
      {
        // Static public assets (icons, foundation art, times audio) rarely
        // change; long cache keeps repeat page opens off the network.
        source: "/icons/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000, immutable" }],
      },
      {
        source: "/foundation/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800" }],
      },
      {
        source: "/audio/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800" }],
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          { key: "Content-Type", value: "application/manifest+json; charset=utf-8" },
          { key: "Cache-Control", value: "public, max-age=3600" },
        ],
      },
    ];
  },
};

export default nextConfig;
