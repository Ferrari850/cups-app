"use client";

import CrashScreen from "@/components/crash-screen";

// A crash on a screen here shows a "try again" message instead of a blank page, and alerts the owner.
export default function Error(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <CrashScreen {...props} />;
}
