import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // The idle dev badge sits on the composer and the sidebar footer.
  devIndicators: false,
  serverExternalPackages: ["pino", "pg", "mammoth", "unpdf", "@electric-sql/pglite", "@electric-sql/pglite-pgvector"],
};

export default nextConfig;
