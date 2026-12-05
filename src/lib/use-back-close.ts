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
// A panel that closes and another that opens in the same moment (e.g. the payment sheet giving
// way to the "done" sheet) must not both touch history: the first one's Back would arrive after
// the second one had added its entry and close it at once. So a closing panel waits a moment
// before going Back, and a panel that opens meanwhile takes over its entry instead.
let pendingBack: ReturnType<typeof setTimeout> | null = null;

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
      const state = { ...(window.history.state ?? {}), cupsLayer: id };
      if (pendingBack !== null) {
        clearTimeout(pendingBack);
        pendingBack = null;
        window.history.replaceState(state, "");
      } else {
        window.history.pushState(state, "");
      }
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
        if (pendingBack !== null) clearTimeout(pendingBack);
        pendingBack = setTimeout(() => {
          pendingBack = null;
          window.history.back();
        }, 0);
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
