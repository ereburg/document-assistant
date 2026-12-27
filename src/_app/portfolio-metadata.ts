import type { Metadata } from "next";
import { betterAuthUrl } from "@/server/auth/secret";

export const description =
  "Задайте вопрос по документам и откройте цитату в оригинале. Контекст выделяет нужную строку даже на сканах PDF.";

export function portfolioMetadata(): Metadata {
  const title = "Контекст · Чат с цитатами на сканах PDF";
  // Resolve at request time so a single standalone build works on different hosts.
  const origin = new URL(betterAuthUrl()).origin;
  const image = {
    url: origin + "/login/social-preview.png",
    width: 1280,
    height: 640,
    alt: "Контекст выделяет на скане строку о выдаче результатов в кабинете 214",
  };
  return {
    openGraph: {
      title,
      description,
      type: "website",
      siteName: "Контекст",
      locale: "ru_RU",
      url: origin + "/login",
      images: [image],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
