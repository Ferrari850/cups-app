"use client";

import type { ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

/**
 * Which receipt printer this device uses. Saved in the browser of each device (till, tablet),
 * because the printer is plugged into one device, not the whole cafe.
 *  - "auto": the old behaviour: Wi-Fi Epson if a printer IP is set, otherwise print by hand.
 *  - "computer": a printer installed on this computer (USB, e.g. E-POS ECO250 on the Windows till).
 *    Receipts print through the browser, silently when Chrome runs with --kiosk-printing.
 *  - "wifi": the Epson ePOS Wi-Fi printer in Settings.
 *  - "off": never print by itself.
 */
export type PrintMode = "auto" | "computer" | "wifi" | "off";
/** feed: blank paper (mm) after the receipt, so the whole receipt has passed the cutter before it cuts. */
export type PrintPrefs = { mode: PrintMode; auto: boolean; feed: number; station: boolean; feedSet?: boolean };
// 0: the space before the cut comes from the printer driver ("Paper Feed After Page"). A blank tail
// drawn by the page stopped the E-POS ECO250 from cutting at all.
export const DEFAULT_FEED = 0;

const KEY = "cups.print";

export function getPrintPrefs(): PrintPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    if (v && ["auto", "computer", "wifi", "off"].includes(v.mode)) {
      let feed = Number(v.feed);
      // Earlier defaults (20, 30 mm) stopped the cut: devices that never changed it go back to 0.
      if (!v.feedSet) feed = DEFAULT_FEED;
      return { mode: v.mode, auto: v.auto !== false, feed: Number.isFinite(feed) && feed >= 0 && feed <= 80 ? feed : DEFAULT_FEED, station: v.station === true, feedSet: v.feedSet === true };
    }
  } catch {}
  return { mode: "auto", auto: true, feed: DEFAULT_FEED, station: false };
}

export function setPrintPrefs(p: PrintPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {}
  window.dispatchEvent(new Event("cups-print-prefs"));
}

/** What actually happens on this device, given the cafe's Wi-Fi printer setting. */
export function effectiveMode(p: PrintPrefs, printerIp: string | null | undefined): "computer" | "wifi" | "off" {
  if (p.mode === "auto") return printerIp ? "wifi" : "off";
  if (p.mode === "wifi" && !printerIp) return "off";
  return p.mode;
}

/**
 * Prints a receipt page without leaving the till: the page loads in a hidden frame and prints itself.
 * With Chrome's --kiosk-printing there is no dialog, it goes straight to the Windows default printer.
 * Prints one at a time (the till and the print station can both ask at once).
 * Resolves true once the page has handed the receipt to the printer, false after 20 s without that.
 */
let queue: Promise<unknown> = Promise.resolve();
export function printInFrame(path: string): Promise<boolean> {
  const job = queue.then(async () => {
    const ok = await printOne(path);
    if (ok) await helperCut();
    return ok;
  });
  queue = job.catch(() => false);
  return job;
}

function printOne(path: string): Promise<boolean> {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  // Not display:none: some browsers won't print a hidden frame.
  Object.assign(frame.style, { position: "fixed", left: "-10000px", top: "0", width: "400px", height: "800px", border: "0", visibility: "hidden" });
  const url = path + (path.includes("?") ? "&" : "?") + "print=1&embed=1";
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      window.removeEventListener("message", onMsg);
      // Leave the frame a moment so the print job finishes spooling, and space out back-to-back receipts.
      setTimeout(() => frame.remove(), 10000);
      setTimeout(() => resolve(ok), 800);
    };
    const onMsg = (e: MessageEvent) => {
      if (e.origin === location.origin && e.source === frame.contentWindow && e.data === "receipt-printed") finish(true);
    };
    window.addEventListener("message", onMsg);
    setTimeout(() => finish(false), 20000);
    frame.src = url;
    document.body.appendChild(frame);
  });
}

/**
 * Prints a receipt drawn on this device (an order taken offline): no server needed. The receipt is
 * drawn into a hidden frame with the app's own styles and printed from there, like printInFrame.
 */
export function printLocal(node: ReactNode): Promise<boolean> {
  const job = queue.then(async () => {
    const ok = await printNodeOnce(node);
    if (ok) await helperCut();
    return ok;
  });
  queue = job.catch(() => false);
  return job;
}

async function printNodeOnce(node: ReactNode): Promise<boolean> {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  Object.assign(frame.style, { position: "fixed", left: "-10000px", top: "0", width: "400px", height: "800px", border: "0", visibility: "hidden" });
  document.body.appendChild(frame);
  const win = frame.contentWindow;
  const doc = frame.contentDocument;
  if (!win || !doc) {
    frame.remove();
    return false;
  }
  doc.open();
  doc.write('<!doctype html><html lang="en" dir="ltr" data-theme="light"><head><meta charset="utf-8"></head><body style="margin:0;background:#fff"><div id="receipt-root"></div></body></html>');
  doc.close();
  // The app's styles, copied in (they are already loaded, so this works with no connection).
  let css = "";
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      css += Array.from(sheet.cssRules, (r) => r.cssText).join("\n") + "\n";
    } catch {}
  }
  const style = doc.createElement("style");
  style.textContent = css + "\n@page { size: auto; margin: 0; }\nhtml, body { background: #fff !important; }";
  doc.head.appendChild(style);
  const root = createRoot(doc.getElementById("receipt-root")!);
  try {
    flushSync(() => root.render(node));
    doc.querySelector<HTMLElement>(".receipt")?.style.setProperty("--tail", `${getPrintPrefs().feed}mm`);
    // Wait for the Arabic font, but never long.
    await Promise.race([doc.fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, 1500))]);
    await new Promise((r) => setTimeout(r, 50));
    win.focus();
    win.print();
    return true;
  } catch {
    return false;
  } finally {
    // Leave the frame a moment so the print job finishes spooling, and space out back-to-back receipts.
    setTimeout(() => {
      root.unmount();
      frame.remove();
    }, 10000);
    await new Promise((r) => setTimeout(r, 800));
  }
}

/* Cut helper: a small program on the Windows till (public/print-helper) that sends the printer's
   ESC/POS cut command after each receipt, because the E-POS driver does not cut Chrome's prints.
   If it isn't installed the call just fails quietly and printing works as before. */
const HELPER = "http://127.0.0.1:9123";
export async function helperCut(): Promise<boolean> {
  try {
    const r = await fetch(`${HELPER}/cut?feed=${getPrintPrefs().feed}`, { method: "POST", signal: AbortSignal.timeout(6000) });
    return r.ok;
  } catch {
    return false;
  }
}
/** Name of the printer the helper cuts on, or null if the helper isn't running on this computer. */
export async function helperStatus(): Promise<string | null> {
  try {
    const r = await fetch(`${HELPER}/ping`, { signal: AbortSignal.timeout(2000) });
    if (!r.ok) return null;
    return (await r.text()).replace(/^ok ?/, "") || "?";
  } catch {
    return null;
  }
}

/* The till is placing an order right now (its receipt is its own to print, not the station's). */
let placing = 0;
/** Call before placing an order; call the returned function once the order is placed (or failed). */
export function startPlacing(): () => void {
  placing++;
  let open = true;
  const done = () => {
    if (!open) return;
    open = false;
    placing--;
  };
  setTimeout(done, 15000); // never hold the station for long if something goes wrong
  return done;
}
export function placingHere() {
  return placing > 0;
}

/* Print station: the till prints new orders from staff phones. Orders this device has already
   printed (or will print itself) are remembered here so nothing prints twice. */
const DONE_KEY = "cups.printed";
const SINCE_KEY = "cups.station.since";

function doneList(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(DONE_KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
export function wasPrinted(id: string) {
  return doneList().includes(id);
}
export function markPrinted(id: string) {
  try {
    const list = doneList().filter((x) => x !== id);
    list.push(id);
    localStorage.setItem(DONE_KEY, JSON.stringify(list.slice(-300)));
  } catch {}
}
/** Newest order time the station has handled. Starts at "now" (or up to 2 hours back after a reload). */
export function stationSince(): string {
  try {
    const v = localStorage.getItem(SINCE_KEY);
    if (v && Date.now() - Date.parse(v) < 2 * 3600_000) return v;
  } catch {}
  const now = new Date().toISOString();
  setStationSince(now);
  return now;
}
export function setStationSince(iso: string) {
  try {
    localStorage.setItem(SINCE_KEY, iso);
  } catch {}
}
