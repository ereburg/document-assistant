import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@context/core", "@context/ui", "@context/demo-data"],
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          {
            key: "Content-Security-Policy",
            value: "base-uri 'self'; frame-ancestors 'none'; object-src 'none'",
          },
        ],
      },
    ];
  },
  // Playwright opens 127.0.0.1. Next blocks dev assets from that host otherwise.
  allowedDevOrigins: ["127.0.0.1"],
  // The idle dev badge sits on the composer and the sidebar footer.
  devIndicators: false,
  serverExternalPackages: [
    "pino",
    "pg",
    "unpdf",
    "@napi-rs/canvas",
    "tesseract.js",
    "@electric-sql/pglite",
    "@electric-sql/pglite-pgvector",
  ],
  experimental: {
    // Proxy clones the body. A 10 MB file plus multipart overhead exceeds the 10 MB default and would be truncated.
    proxyClientMaxBodySize: "12mb",
  },
  outputFileTracingIncludes: {
    "/*": [
      "./eval/docs/**/*",
      "./eval/demo/**/*",
      "./node_modules/@tesseract.js-data/**/*",
      "./node_modules/tesseract.js-core/**/*",
      "./node_modules/tesseract.js/**/*",
      "./drizzle/**/*",
      "./node_modules/@electric-sql/pglite/dist/**/*",
      "./node_modules/@electric-sql/pglite-pgvector/dist/**/*",
    ],
  },
};

export default nextConfig;
