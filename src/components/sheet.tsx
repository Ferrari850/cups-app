"use client";

import { useEffect, useRef } from "react";
import { atLeast } from "@/lib/design-tokens";
import { useBackClose } from "@/lib/use-back-close";

/**
 * A panel over the page. On a phone it slides up from the bottom, with a grab handle: drag it
 * down to close, or tap outside, or the close button. On a tablet or computer it is a centered
 * dialog that closes with Escape or a click outside. Focus moves into it and back when it closes.
 */
export default function Sheet({
  children,
  onClose,
  label,
  closeLabel = "Close",
  className = "",
  full = false,
}: {
  children: React.ReactNode;
  onClose: () => void;
  label?: string;
  closeLabel?: string;
  className?: string;
  /** Long or complex forms: the whole screen on a phone, a wider dialog elsewhere. */
  full?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // Back (gesture, button or browser) closes the panel instead of leaving the page.
  useBackClose(true, () => close.current());

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const first = panel.current?.querySelector<HTMLElement>("input:not([type=hidden]), button:not([data-sheet-close]), [href], select, textarea");
    // Only jump into a text box on a computer; on a phone that would pop the keyboard up.
    if (first && (first.tagName !== "INPUT" || window.matchMedia("(pointer: fine)").matches)) first.focus({ preventScroll: true });
    else panel.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close.current();
      // Keyboard: Tab and Shift+Tab go round the panel's controls and never behind it.
      if (e.key !== "Tab" || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      const at = document.activeElement as HTMLElement | null;
      const outside = !at || !panel.current.contains(at);
      if (e.shiftKey && (at === first || outside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (at === last || outside)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  // Drag down to close (phones). Starts only from the handle area or when the sheet is scrolled to the top.
  const drag = useRef<{ y: number; dy: number; t: number } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" || atLeast("sm")) return;
    const el = panel.current;
    if (!el || el.scrollTop > 0) return;
    const fromHandle = (e.target as Element).closest("[data-sheet-handle]");
    if (!fromHandle && (e.target as Element).closest("input, select, textarea, button, a")) return;
    drag.current = { y: e.clientY, dy: 0, t: performance.now() };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const el = panel.current;
    if (!d || !el) return;
    d.dy = Math.max(0, e.clientY - d.y);
    if (d.dy > 4) {
      el.style.transition = "none";
      el.style.transform = `translateY(${d.dy}px)`;
    }
  };
  const onUp = () => {
    const d = drag.current;
    const el = panel.current;
    drag.current = null;
    if (!d || !el) return;
    const fast = d.dy / Math.max(1, performance.now() - d.t) > 0.6;
    el.style.transition = "transform 200ms var(--ease-out)";
    if (d.dy > el.offsetHeight * 0.3 || (fast && d.dy > 40)) {
      el.style.transform = "translateY(100%)";
      window.setTimeout(() => close.current(), 180);
    } else {
      el.style.transform = "";
    }
  };

  return (
    <div
      className="scrim fixed inset-0 z-(--z-sheet) flex animate-fade-in items-end justify-center p-0 sm:items-center sm:p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={`relative w-full animate-sheet-up ${full ? "h-dvh max-h-dvh rounded-none pt-[max(0.75rem,env(safe-area-inset-top))] sm:h-auto sm:max-h-[92dvh] sm:max-w-2xl" : "max-h-[92dvh] max-w-lg rounded-t-sheet pt-3"} overflow-y-auto overscroll-contain glass-panel px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] outline-none sm:animate-pop-in sm:rounded-panel sm:pt-5 ${className}`}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <div data-sheet-handle className="-mx-5 -mt-3 mb-1 flex h-6 touch-none items-center justify-center sm:hidden" aria-hidden>
          <span className="h-1 w-10 rounded-full bg-bean-300" />
        </div>
        <button
          type="button"
          data-sheet-close
          onClick={onClose}
          aria-label={closeLabel}
          data-tip={closeLabel}
          className="icon-btn absolute end-2 top-2 z-10 text-bean-500 sm:end-3 sm:top-3"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
        {children}
      </div>
    </div>
  );
}
