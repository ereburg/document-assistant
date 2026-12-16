import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Playwright opens 127.0.0.1. Next blocks dev assets from that host otherwise.
  allowedDevOrigins: ["127.0.0.1"],
  // The idle dev badge sits on the composer and the sidebar footer.
  devIndicators: false,
  serverExternalPackages: ["pino", "pg", "mammoth", "unpdf", "@electric-sql/pglite", "@electric-sql/pglite-pgvector"],
  outputFileTracingIncludes: {
    "/*": ["./eval/docs/**/*", "./drizzle/**/*.sql", "./node_modules/@electric-sql/pglite/dist/**/*", "./node_modules/@electric-sql/pglite-pgvector/dist/**/*"],
  },
};

export default nextConfig;
