import type { Metadata, Viewport } from "next";
import { description } from "@/_app/portfolio-metadata";
import { QueryProvider } from "@/_app";
import { themeTransitionBlocker } from "@/shared/lib/theme-transition";
import "./globals.css";
import "./workspace.css";
import "./account.css";
import "./demo.css";
import "./quota.css";

const themeScript = `(function(){try{var s=localStorage.getItem("theme");var d=s==="dark"||(s!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);var style=document.createElement("style");style.appendChild(document.createTextNode(${JSON.stringify(themeTransitionBlocker)}));document.head.appendChild(style);document.documentElement.classList.toggle("dark",d);try{(document.defaultView||window).getComputedStyle(document.documentElement);}catch(e2){}setTimeout(function(){style.remove();},1);}catch(e){}})();`;

export const viewport: Viewport = { colorScheme: "light dark" };

export const metadata: Metadata = {
  title: {
    default: "Контекст · Ассистент по документам",
    template: "%s · Ассистент по документам",
  },
  description,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="h-dvh overflow-hidden antialiased">
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
