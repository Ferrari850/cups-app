"use client";

import { useEffect, useRef } from "react";

/**
 * Makes the phone's Back gesture/button (and the browser's Back) close an open panel, like a
 * native app, instead of leaving the page. While `open`, one history entry is added for the
 * panel; Back removes it and calls onClose. Closing the panel any other way removes the entry
 * again, so history stays as it was. The entry keeps Next.js's own state, so the router is not
 * disturbed. `consume()` is for a panel that navigates away: the new page then takes the
 * panel's place in history instead of piling up behind it.
 */
export function useBackClose(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  const entry = useRef<{ id: string; done: boolean } | null>(null);

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const id = Math.random().toString(36).slice(2);
    const me = { id, done: false };
    entry.current = me;
    try {
      window.history.pushState({ ...(window.history.state ?? {}), cupsLayer: id }, "");
    } catch {
      me.done = true;
    }
    const onPop = () => {
      if (me.done || window.history.state?.cupsLayer === id) return;
      me.done = true;
      close.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (!me.done && window.history.state?.cupsLayer === id) {
        me.done = true;
        window.history.back();
      }
      me.done = true;
    };
  }, [open]);

  const api = useRef({
    /** Ends the panel's hold on history. True when its entry is the current one (replace it). */
    consume() {
      const me = entry.current;
      if (!me || me.done) return false;
      me.done = true;
      return window.history.state?.cupsLayer === me.id;
    },
  });
  return api.current;
}
