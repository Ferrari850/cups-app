"use client";

import { useEffect, useState } from "react";
import { toast } from "@/lib/feedback";

/**
 * A thin bar under the header while the device has no internet, so nobody wonders why a save
 * failed. What is on screen stays readable; the POS keeps working on its own (offline orders).
 * When the connection comes back, a short "back online" note replaces it.
 */
export default function OfflineBanner({ label, back }: { label: string; back: string }) {
  const [off, setOff] = useState(false);
  useEffect(() => {
    setOff(!navigator.onLine);
    const down = () => setOff(true);
    const up = () => {
      setOff(false);
      toast(back);
    };
    window.addEventListener("offline", down);
    window.addEventListener("online", up);
    return () => {
      window.removeEventListener("offline", down);
      window.removeEventListener("online", up);
    };
  }, [back]);
  if (!off) return null;
  return (
    <div role="status" className="animate-drop-down border-b border-warning-line bg-warning-soft px-safe py-1.5 text-center text-xs font-medium text-warning-ink print:hidden">
      {label}
    </div>
  );
}
