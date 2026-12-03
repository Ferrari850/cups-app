"use client";

import { useEffect } from "react";

const TEXT = {
  en: {
    title: "Something went wrong on this screen",
    body: "The owner has been told automatically. Try again, or go back to Home.",
    retry: "Try again",
    home: "Home",
    netTitle: "Connection problem",
    netBody: "The internet dropped or is very slow, so this screen couldn't load. Nothing was lost. Check the connection and try again.",
  },
  ar: {
    title: "حدث خطأ في هذه الشاشة",
    body: "تم إبلاغ المالك تلقائياً. حاول مرة أخرى أو ارجع إلى الرئيسية.",
    retry: "حاول مرة أخرى",
    home: "الرئيسية",
    netTitle: "مشكلة في الاتصال",
    netBody: "انقطع الإنترنت أو أصبح بطيئاً جداً، لذلك لم تُفتح هذه الشاشة. لم يضِع شيء. تحقق من الاتصال وحاول مرة أخرى.",
  },
};

/** A failure of the connection, not of the app: offline, a dropped request, or a file from an older version. */
export function isNetworkError(error: Error) {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  return /Failed to fetch|NetworkError|Load failed|network connection was lost|ChunkLoadError|Loading (CSS )?chunk|fetch failed|The Internet connection appears to be offline/i.test(`${error.name} ${error.message}`);
}

/** Sends a crash in the browser to the server once. Server errors (with a digest) are already recorded there. */
export function useReportCrash(error: Error & { digest?: string }) {
  useEffect(() => {
    if (error.digest || isNetworkError(error)) return;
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
  const net = isNetworkError(error);
  return (
    <div role="alert" className="mx-auto flex min-h-[50dvh] max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="h2">{net ? t.netTitle : t.title}</h1>
      <p className="muted">{net ? t.netBody : t.body}</p>
      {error.digest && !net && <p className="muted num text-xs">#{error.digest}</p>}
      <div className="mt-2 flex gap-2">
        {/* A connection failure: reload the page fresh; otherwise re-render this screen. */}
        <button type="button" onClick={net ? () => window.location.reload() : reset} className="btn-primary">{t.retry}</button>
        {/* A full page load on purpose: after a crash, start the app fresh. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="btn-secondary">{t.home}</a>
      </div>
    </div>
  );
}
