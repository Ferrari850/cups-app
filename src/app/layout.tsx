import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/ibm-plex-sans/latin-700.css";
// Receipts keep their heavier print font.
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-500.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-600.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-700.css";
import "./globals.css";
import { getLocale } from "@/lib/session";
import { getDict } from "@/lib/i18n";
import Toaster from "@/components/toaster";
import KeyboardWatch from "@/components/keyboard-watch";
import AppRuntime from "@/components/app-runtime";
import Tooltips from "@/components/tooltips";
import FxProbe from "@/components/fx-probe";
import { themeColors } from "@/lib/design-tokens";

// Before the first paint: solid surfaces instead of frosted glass on low-power devices, data saver,
// or when a slow device was seen recently (fx-probe.tsx). Glass stays on everywhere else.
const FX_SCRIPT = `try{var d=document.documentElement,n=navigator,s=JSON.parse(localStorage.getItem("cups-fx")||"null");if(s&&s.until>Date.now())d.dataset.fx=s.fx;else if((n.deviceMemory&&n.deviceMemory<=2)||(n.hardwareConcurrency&&n.hardwareConcurrency<=2)||(n.connection&&n.connection.saveData))d.dataset.fx="lite"}catch(e){}`;

export const metadata: Metadata = {
  title: "Cups",
  description: "Cafe schedules, events, invoices and costs",
  icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Cups", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: themeColors.light },
    { media: "(prefers-color-scheme: dark)", color: themeColors.dark },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Android: the keyboard shrinks the page instead of covering it, so bottom buttons stay above it.
  interactiveWidget: "resizes-content",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [locale, jar] = await Promise.all([getLocale(), cookies()]);
  // Light or dark as picked on this device; no cookie means follow the phone's setting.
  const theme = jar.get("theme")?.value;
  // Compact, standard or touch-sized controls as picked on this device; none means by input type.
  const density = jar.get("density")?.value;
  return (
    <html
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      data-theme={theme === "light" || theme === "dark" ? theme : undefined}
      data-density={density === "compact" || density === "standard" || density === "touch" ? density : undefined}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: FX_SCRIPT }} />
        {/* Menu photos, invoice pages and live POS updates come from the database server: open
            that connection early instead of when the first request needs it. */}
        {process.env.NEXT_PUBLIC_SUPABASE_URL && <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} crossOrigin="" />}
      </head>
      <body className="min-h-dvh antialiased">
        {children}
        <Toaster />
        <KeyboardWatch />
        <AppRuntime offlineSave={getDict(locale).offlineNotSaved} />
        <Tooltips />
        <FxProbe />
      </body>
    </html>
  );
}
