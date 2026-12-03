"use client";

import { useEffect } from "react";

/**
 * Keeps the on-screen keyboard from covering what someone is typing into.
 * On touch screens, while the keyboard is up, <html data-keyboard="open"> is set: the tab bar and
 * anything marked data-keyboard-hide step aside, so they can't sit on top of a field or a Save
 * button. The field in use is scrolled into the visible part of the screen.
 */
export default function KeyboardWatch() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv || !window.matchMedia("(pointer: coarse)").matches) return;
    const root = document.documentElement;
    const typing = (el: Element | null): el is HTMLElement =>
      !!el && (el.matches("textarea, select, [contenteditable=true]") || (el.matches("input") && !/^(checkbox|radio|button|submit|range|color|file|reset)$/.test((el as HTMLInputElement).type)));
    let timer = 0;
    const reveal = () => {
      const el = document.activeElement;
      if (!typing(el)) return;
      window.clearTimeout(timer);
      // Wait for the keyboard animation to finish, then bring the field (and its error) into view.
      timer = window.setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 280);
    };
    // The keyboard either overlays the page (iPhone: visible part shrinks) or resizes it (Android
    // with interactive-widget=resizes-content: the whole window shrinks). Compare with the height
    // seen while nobody was typing; a rotation or split-screen change resets that height.
    let base = vv.height;
    let width = vv.width;
    const update = () => {
      const isTyping = typing(document.activeElement);
      if (!isTyping || Math.abs(vv.width - width) > 40) {
        width = vv.width;
        base = vv.height;
      }
      const open = isTyping && (window.innerHeight - vv.height > 120 || base - vv.height > 120);
      if (open) root.dataset.keyboard = "open";
      else delete root.dataset.keyboard;
      if (open) reveal();
    };
    const onFocusOut = () => window.setTimeout(update, 50);
    vv.addEventListener("resize", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusin", reveal);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      window.clearTimeout(timer);
      vv.removeEventListener("resize", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusin", reveal);
      document.removeEventListener("focusout", onFocusOut);
      delete root.dataset.keyboard;
    };
  }, []);
  return null;
}
