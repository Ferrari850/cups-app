"use client";

import { useEffect } from "react";

const TEXT = {
  en: {
    title: "Something went wrong on this screen",
    body: "The owner has been told automatically. Try again, or go back to Home.",
    retry: "Try again",
    home: "Home",
  },
  ar: {
    title: "حدث خطأ في هذه الشاشة",
    body: "تم إبلاغ المالك تلقائياً. حاول مرة أخرى أو ارجع إلى الرئيسية.",
    retry: "حاول مرة أخرى",
    home: "الرئيسية",
  },
};

/** Sends a crash in the browser to the server once. Server errors (with a digest) are already recorded there. */
export function useReportCrash(error: Error & { digest?: string }) {
  useEffect(() => {
    if (error.digest) return;
    const body = JSON.stringify({
      message: `${error.name ?? "Error"}: ${error.message}`,
      stack: error.stack ?? null,
      path: window.location.pathname,
    });
    fetch("/api/report-error", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
  }, [error]);
}

export default function CrashScreen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useReportCrash(error);
  const lang = typeof document !== "undefined" && document.documentElement.lang === "ar" ? "ar" : "en";
  const t = TEXT[lang];
  return (
    <div role="alert" className="mx-auto flex min-h-[50dvh] max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="h2">{t.title}</h1>
      <p className="muted">{t.body}</p>
      {error.digest && <p className="muted num text-xs">#{error.digest}</p>}
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={reset} className="btn-primary">{t.retry}</button>
        {/* A full page load on purpose: after a crash, start the app fresh. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="btn-secondary">{t.home}</a>
      </div>
    </div>
  );
}
