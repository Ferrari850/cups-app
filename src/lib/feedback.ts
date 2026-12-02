/**
 * Feedback helpers for client components: a short vibration on phones that support it, and
 * toast messages shown by components/toaster.tsx.
 */

type Haptic = "tap" | "success" | "error";
const PATTERNS: Record<Haptic, number | number[]> = { tap: 8, success: [12, 40, 18], error: [30, 50, 30] };

/** A light buzz on Android phones (iPhones and computers have no web vibration; nothing happens). */
export function haptic(kind: Haptic = "tap") {
  try {
    if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    if (localStorage.getItem("cups-haptics") === "off") return;
    navigator.vibrate(PATTERNS[kind]);
  } catch {
    /* not supported: no buzz */
  }
}

export type ToastTone = "success" | "error" | "info";
export const TOAST_EVENT = "cups:toast";

/** Show a short message at the bottom (phone) or corner (computer). */
export function toast(message: string, tone: ToastTone = "success") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: { message, tone } }));
  if (tone !== "info") haptic(tone);
}
