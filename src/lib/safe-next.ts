/**
 * Where to go after signing in, from the ?next= of a link that needed a login (a shared link, a
 * notification, an app shortcut). Only a path inside this app is accepted, never another site.
 */
export function safeNext(next: unknown): string {
  if (typeof next !== "string" || next.length > 512) return "/";
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f]/.test(next)) return "/";
  if (next === "/login" || next.startsWith("/login?") || next.startsWith("/api/")) return "/";
  return next;
}
