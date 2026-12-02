"use client";

import { useEffect } from "react";

/**
 * Turns frosted glass off on devices that struggle with it. layout.tsx already switches to solid
 * surfaces on low-memory or 2-core devices before the first paint; this also watches the first
 * second of real frames and, if they are slow, switches to solid and remembers it for a week.
 */
export default function FxProbe() {
  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.fx === "lite") return;
    let raf = 0;
    const start = window.setTimeout(() => {
      const gaps: number[] = [];
      let last = performance.now();
      const tick = (now: number) => {
        gaps.push(now - last);
        last = now;
        if (gaps.length < 40) raf = requestAnimationFrame(tick);
        else {
          if (document.visibilityState !== "visible") return;
          const sorted = gaps.slice(1).sort((a, b) => a - b);
          const median = sorted[Math.floor(sorted.length / 2)];
          if (median > 32) {
            root.dataset.fx = "lite";
            try {
              localStorage.setItem("cups-fx", JSON.stringify({ fx: "lite", until: Date.now() + 7 * 864e5 }));
            } catch {}
          }
        }
      };
      raf = requestAnimationFrame(tick);
    }, 1500);
    return () => {
      window.clearTimeout(start);
      cancelAnimationFrame(raf);
    };
  }, []);
  return null;
}
