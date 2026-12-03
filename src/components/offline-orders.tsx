"use client";

import { useEffect, useRef, useState } from "react";
import type { Locale } from "@/lib/format";
import { fmtAED } from "@/lib/format";
import type { OfflineLabels as Labels } from "./offline-labels";
import { onSavedOrders, removeSaved, retrySaved, savedOrders, sendAllSaved, type SavedOrder } from "@/lib/offline-orders";


/**
 * Orders taken offline on this device: sends them by itself whenever the connection is there,
 * and shows how many are still waiting. Runs on every screen of the app (header), so saved
 * orders go out even if the POS screen is closed.
 */
export default function OfflineOrders({ t, locale, isManager }: { t: Labels; locale: Locale; isManager: boolean }) {
  const [list, setList] = useState<SavedOrder[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Lets the POS page open with no internet after a reload (public/sw.js).
    navigator.serviceWorker?.register("/sw.js").catch(() => {});
    const read = () => setList(savedOrders());
    read();
    const off = onSavedOrders(read);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const send = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (savedOrders().some((o) => !o.stuck)) sendAllSaved().catch(() => {});
      }, 1500);
    };
    send();
    window.addEventListener("online", send);
    // Wi-Fi can be "connected" with no internet, so keep trying while anything is waiting.
    const poll = setInterval(send, 20_000);
    return () => {
      off();
      if (timer) clearTimeout(timer);
      window.removeEventListener("online", send);
      clearInterval(poll);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  if (!list.length) return null;
  const stuck = list.filter((o) => o.stuck).length;
  const waiting = list.length - stuck;

  async function sendNow() {
    setBusy(true);
    try {
      await sendAllSaved();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${stuck ? "bg-danger-muted text-danger-ink" : "bg-warning-muted text-warning-ink"}`}
      >
        <span className={`h-2 w-2 rounded-full ${stuck ? "bg-danger" : "animate-pulse bg-warning"}`} />
        <span className="num">
          {[waiting && t.offlineWaiting.replace("{n}", String(waiting)), stuck && t.offlineStuck.replace("{n}", String(stuck))].filter(Boolean).join(" · ")}
        </span>
      </button>
      {open && (
        <div className="absolute end-0 top-full z-(--z-drawer) mt-2 w-[min(22rem,calc(100vw-1.5rem))] glass-panel rounded-2xl p-3 text-sm">
          <div className="font-bold">{t.offlineTitle}</div>
          <p className="muted mb-2 text-xs">{t.offlineHint}</p>
          <ul className="max-h-[50dvh] space-y-1.5 overflow-y-auto">
            {list.map((o) => (
              <li key={o.ref} className={`rounded-xl px-2.5 py-2 ${o.stuck ? "bg-danger-soft" : "bg-bean-50"}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="num font-bold">L{o.localNo}</span>
                  <span className="num muted text-xs">
                    {t.offlineTaken}{" "}
                    {new Intl.DateTimeFormat(locale === "ar" ? "ar-AE" : "en-GB", { timeZone: "Asia/Dubai", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "short" }).format(new Date(o.takenAt))}
                  </span>
                  <span className="num font-bold">{fmtAED(Number(o.receipt.total), locale)}</span>
                </div>
                {o.error && o.stuck && <div className="mt-1 break-words text-xs text-danger-ink">{o.error}</div>}
                {o.stuck && (
                  <div className="mt-1.5 flex gap-2">
                    <button type="button" className="btn-secondary btn-sm" onClick={() => (retrySaved(o.ref), sendNow())}>
                      {t.offlineRetry}
                    </button>
                    {isManager && (
                      <button
                        type="button"
                        className="btn-sm ms-auto rounded-xl px-2 font-semibold text-danger-ink"
                        onClick={() => confirm(t.offlineRemoveConfirm) && removeSaved(o.ref)}
                      >
                        {t.offlineRemove}
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {waiting > 0 && (
            <button type="button" className="btn-primary btn-sm mt-2 w-full" disabled={busy} onClick={sendNow}>
              {t.offlineSendNow}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
