"use client";

import { useEffect, useState } from "react";
import { TOAST_EVENT, type ToastTone } from "@/lib/feedback";

type T = { id: number; message: string; tone: ToastTone; leaving?: boolean };

/**
 * Success and error messages. Above the tab bar on a phone, bottom corner on a computer.
 * Read out by screen readers; errors stay longer. Tap or click to dismiss.
 */
export default function Toaster() {
  const [items, setItems] = useState<T[]>([]);
  useEffect(() => {
    let n = 0;
    const onToast = (e: Event) => {
      const { message, tone } = (e as CustomEvent<{ message: string; tone: ToastTone }>).detail;
      const id = ++n;
      setItems((xs) => [...xs.slice(-2), { id, message, tone }]);
      const ms = tone === "error" ? 6000 : 3000;
      window.setTimeout(() => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, leaving: true } : x))), ms);
      window.setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), ms + 200);
    };
    window.addEventListener(TOAST_EVENT, onToast);
    return () => window.removeEventListener(TOAST_EVENT, onToast);
  }, []);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-(--z-toast) flex flex-col items-center gap-2 px-4 md:inset-x-auto md:end-4 md:bottom-4 md:items-end"
    >
      {items.map((x) => (
        <button
          key={x.id}
          type="button"
          role={x.tone === "error" ? "alert" : "status"}
          onClick={() => setItems((xs) => xs.filter((y) => y.id !== x.id))}
          className={`pointer-events-auto flex min-h-11 max-w-sm items-center gap-2.5 rounded-xl px-4 py-2.5 text-start text-sm font-medium shadow-float transition-opacity duration-(--duration-base) ${
            x.leaving ? "opacity-0" : "animate-pop-in"
          } ${x.tone === "error" ? "bg-danger text-on-status" : "bg-bean-900 text-page"}`}
        >
          {x.tone === "success" && (
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 animate-check text-success-ink" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden>
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          )}
          {x.tone === "error" && (
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7.5v5.5M12 16.5v.01" />
            </svg>
          )}
          <span>{x.message}</span>
        </button>
      ))}
    </div>
  );
}
