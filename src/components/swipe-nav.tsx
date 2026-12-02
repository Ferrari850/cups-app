"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { haptic } from "@/lib/feedback";

/**
 * Swipe sideways on a touch screen to go to the previous or next day or week. Only a shortcut:
 * the same moves always have visible arrow buttons. Follows reading direction (swiping toward the
 * start goes forward, as when turning a page), ignores mostly-vertical swipes so scrolling is
 * untouched, and ignores swipes that start on something that scrolls sideways itself.
 */
export default function SwipeNav({ prev, next, children }: { prev?: string; next?: string; children: React.ReactNode }) {
  const router = useRouter();
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  return (
    <div
      onTouchStart={(e) => {
        const el = e.target as HTMLElement;
        if (e.touches.length !== 1 || el.closest("input, select, textarea, [data-no-swipe], .overflow-x-auto")) return;
        start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
      }}
      onTouchEnd={(e) => {
        const s = start.current;
        start.current = null;
        if (!s || Date.now() - s.t > 600) return;
        const dx = e.changedTouches[0].clientX - s.x;
        const dy = e.changedTouches[0].clientY - s.y;
        if (Math.abs(dx) < 80 || Math.abs(dx) < Math.abs(dy) * 2) return;
        const rtl = document.documentElement.dir === "rtl";
        const forward = rtl ? dx > 0 : dx < 0;
        const href = forward ? next : prev;
        if (!href) return;
        haptic("tap");
        router.push(href);
      }}
    >
      {children}
    </div>
  );
}
