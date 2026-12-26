import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // The idle dev badge sits on the composer and the sidebar footer.
  devIndicators: false,
  outputFileTracingIncludes: {
    "/*": [
      "./node_modules/@tesseract.js-data/*/4.0.0_best_int/*.gz",
      "./node_modules/tesseract.js/src/**/*",
      "./node_modules/tesseract.js-core/**/*",
    ],
  },
  serverExternalPackages: [
    "pino",
    "pg",
    "mammoth",
    "unpdf",
    "@napi-rs/canvas",
    "tesseract.js",
    "@tesseract.js-data/rus",
    "@tesseract.js-data/eng",
  ],
};

export default nextConfig;
