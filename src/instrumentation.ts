import type { Instrumentation } from "next";

/**
 * Server errors (a page, a server action or an API route throwing) are recorded and the owner is
 * alerted. The browser only sees an error id ("digest"); the real message is kept here.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const e = err as Error & { digest?: string };
  // Redirects and "not found" are thrown on purpose by Next.js; they are not crashes.
  if (typeof e?.digest === "string" && /^NEXT_(REDIRECT|NOT_FOUND|HTTP_ERROR_FALLBACK)/.test(e.digest)) return;
  const { reportError } = await import("./lib/error-report");
  await reportError({
    source: "server",
    path: request.path,
    message: e?.message ?? String(err),
    digest: e?.digest ?? null,
    detail: {
      stack: e?.stack ?? null,
      method: request.method,
      routePath: context.routePath,
      routeType: context.routeType,
      renderSource: (context as { renderSource?: string }).renderSource ?? null,
    },
  });
};
