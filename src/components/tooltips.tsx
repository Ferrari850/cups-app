"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Tooltips for the whole app, drawn in one place so a scrolling menu can't clip them.
 * Any element with `data-tip="Label"` gets one: after a short pause on mouse or trackpad hover,
 * or at once on keyboard focus. Never on touch, and never the only way to learn what a control
 * does: the same text is also the control's accessible name or visible elsewhere.
 * `data-tip-side="end"` puts it beside the element (for the icon rail); default is below.
 * `data-tip-keys="Ctrl K"` adds a keyboard shortcut hint. `data-tip-auto` shows it only while the
 * element's [data-nav-label] is hidden (the icon rail).
 */
export default function Tooltips() {
  const [tip, setTip] = useState<{ text: string; keys?: string; x: number; y: number; side: "end" | "below" } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const target = (e: Event) => (e.target instanceof Element ? (e.target.closest("[data-tip]") as HTMLElement | null) : null);
    const show = (el: HTMLElement) => {
      // data-tip-auto: only while the element's own name is hidden (icon rail, compact menu).
      if (el.dataset.tipAuto !== undefined) {
        const name = el.querySelector<HTMLElement>("[data-nav-label]");
        if (name && getComputedStyle(name).display !== "none") return;
      }
      const r = el.getBoundingClientRect();
      const rtl = document.documentElement.dir === "rtl";
      const side = el.dataset.tipSide === "end" ? "end" : "below";
      const x = side === "end" ? (rtl ? r.left - 8 : r.right + 8) : r.left + r.width / 2;
      const y = side === "end" ? r.top + r.height / 2 : r.bottom + 6;
      setTip({ text: el.dataset.tip ?? "", keys: el.dataset.tipKeys, x, y, side });
    };
    const hide = () => {
      window.clearTimeout(timer.current);
      setTip(null);
    };
    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const el = target(e);
      window.clearTimeout(timer.current);
      if (!el) return setTip(null);
      timer.current = window.setTimeout(() => show(el), 450);
    };
    const onFocus = (e: FocusEvent) => {
      const el = target(e);
      if (el && el.matches(":focus-visible")) show(el);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();
    document.addEventListener("pointerover", onOver);
    document.addEventListener("pointerdown", hide, true);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", hide);
    document.addEventListener("scroll", hide, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerdown", hide, true);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("scroll", hide, true);
      document.removeEventListener("keydown", onKey);
      window.clearTimeout(timer.current);
    };
  }, []);

  // Keep the bubble on screen.
  const ref = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
  useEffect(() => {
    if (!tip || !ref.current) return setShift(0);
    const r = ref.current.getBoundingClientRect();
    const pad = 8;
    setShift(r.left < pad ? pad - r.left : r.right > window.innerWidth - pad ? window.innerWidth - pad - r.right : 0);
  }, [tip]);

  if (!tip) return null;
  const rtl = typeof document !== "undefined" && document.documentElement.dir === "rtl";
  const transform =
    tip.side === "end" ? `translate(${rtl ? "-100%" : "0"}, -50%)` : `translate(calc(-50% + ${shift}px), 0)`;
  return (
    <div ref={ref} role="tooltip" className="tip" style={{ left: tip.x, top: tip.y, transform }}>
      {tip.text}
      {tip.keys && <kbd>{tip.keys}</kbd>}
    </div>
  );
}
