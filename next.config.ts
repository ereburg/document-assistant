import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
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
