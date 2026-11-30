"use client";

import "./globals.css";
import CrashScreen from "@/components/crash-screen";

// Last resort when the whole app fails to load (the root layout itself crashed).
export default function GlobalError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        <CrashScreen {...props} />
      </body>
    </html>
  );
}
