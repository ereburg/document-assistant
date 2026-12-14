import type { Metadata } from "next";
import { Shell } from "@/components/shell";
import "./globals.css";

const themeScript = `(function(){try{var s=localStorage.getItem("theme");var d=s==="dark"||(s!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);}catch(e){}})();`;

export const metadata: Metadata = {
  title: {
    default: "Ассистент по документам",
    template: "%s · Ассистент по документам",
  },
  description: "AI-ассистент, который отвечает по загруженным документам с цитатами на источники.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="h-dvh overflow-hidden">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
