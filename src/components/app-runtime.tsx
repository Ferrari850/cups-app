"use client";

import { useEffect } from "react";
import { toast } from "@/lib/feedback";

/**
 * Runs once in every window of the app:
 *  - Installs the small offline helper (public/sw.js): the POS opens with no internet, other pages
 *    show a clear "No internet" page instead of the browser's error. It checks for a newer helper
 *    each time the app comes back to the screen, so an installed app never runs an old one.
 *  - After a new version of the app is published, a window that was left open can ask for files
 *    that no longer exist. That is caught and the window reloads once, quietly, to the new version.
 *  - With no internet, pressing Save on a form says so at once and keeps what was typed, instead
 *    of waiting and then failing. (The POS sells offline through its own queue, not forms.)
 */
export default function AppRuntime({ offlineSave }: { offlineSave: string }) {
  useEffect(() => {
    const sw = navigator.serviceWorker;
    let reg: ServiceWorkerRegistration | undefined;
    sw?.register("/sw.js", { updateViaCache: "none" })
      .then((r) => (reg = r))
      .catch(() => {});
    const onShow = () => {
      if (document.visibilityState === "visible" && navigator.onLine) reg?.update().catch(() => {});
    };
    document.addEventListener("visibilitychange", onShow);

    const stale = (msg: string) => /ChunkLoadError|Loading (CSS )?chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(msg);
    const reloadOnce = (msg: string) => {
      if (!stale(msg) || !navigator.onLine) return;
      try {
        const last = Number(sessionStorage.getItem("cups-reloaded") ?? 0);
        if (Date.now() - last < 30_000) return; // never loop
        sessionStorage.setItem("cups-reloaded", String(Date.now()));
      } catch {
        return;
      }
      window.location.reload();
    };
    const onError = (e: ErrorEvent) => reloadOnce(`${e.message} ${e.error?.name ?? ""}`);
    const onRejection = (e: PromiseRejectionEvent) => reloadOnce(`${e.reason?.message ?? e.reason} ${e.reason?.name ?? ""}`);
    const onSubmit = (e: SubmitEvent) => {
      if (navigator.onLine) return;
      const form = e.target as HTMLFormElement;
      if (form.method === "get" && !form.hasAttribute("action")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      toast(offlineSave, "error");
    };
    // On window, so it runs before React (which listens on the document) and the form stays open.
    window.addEventListener("submit", onSubmit, true);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, [offlineSave]);
  return null;
}
