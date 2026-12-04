"use client";

/**
 * Offline POS: every order is saved on this device first, then sent. If the internet is down
 * (or too slow) the order stays saved here, the sale carries on, and it is sent by itself when
 * the connection is back. Each order carries its own id (client_ref), so sending it twice never
 * makes two orders (migration 0011).
 *
 * Saved in this browser (localStorage), so a saved order survives a reload or a restart of the POS.
 */

import { createClient } from "@/lib/supabase/client";
import { markPrinted, startPlacing } from "@/lib/device-print";
import type { ReceiptOrder } from "@/lib/receipt";
import type { Settings } from "@/lib/pos";
import type { OrderCustomer } from "@/lib/customers";
import { walletNudge, welcomeCustomer } from "@/app/(pos)/pos/actions";

export type OrderPayload = {
  channel_id: string;
  lines: { menu_item_id: string; qty: number; options: string[]; note?: string; unit_price?: number; reward?: boolean; app_reward?: boolean }[];
  payments: { method: "cash" | "card" | "app"; amount: number }[];
  car_plate?: string;
  car_color?: string;
  parking_spot?: string;
  customer_name?: string;
  customer_phone?: string;
  loyalty_phone?: string; // stamp card (migration 0013): the customer is found or added by this phone
  external_ref?: string;
  notes?: string;
  client_ref: string;
  taken_at: string;
  offline?: boolean;
};

export type SavedOrder = {
  ref: string;
  localNo: number; // "L12" on the receipt until the order is sent and gets its real number
  takenAt: string;
  payload: OrderPayload;
  draw?: { name: string; phone: string };
  receipt: ReceiptOrder; // to print the receipt without the server
  settings: Settings | null;
  printed?: boolean; // its receipt already printed on this device
  tries: number;
  error?: string; // last reason it could not be sent
  stuck?: boolean; // the database refused it: someone needs to look (retry or remove)
  busyUntil?: number; // being sent right now (by this tab or another one)
};

export type PlacedOrder = { id: string; ticket_no: number; invoice_no: number; total: number; customer?: OrderCustomer | null };
export type SendResult =
  | { kind: "sent"; order: PlacedOrder; drawError?: string }
  | { kind: "offline"; error: string }
  | { kind: "refused"; error: string };

const KEY = "cups.offline.orders";
const NO_KEY = "cups.offline.no";
const EVENT = "cups-offline-orders";

function read(): SavedOrder[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function write(list: SavedOrder[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

export function savedOrders(): SavedOrder[] {
  return read();
}

/** Calls back when the saved orders change (in this tab or another one). */
export function onSavedOrders(cb: () => void): () => void {
  const onStorage = (e: StorageEvent) => e.key === KEY && cb();
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** Next offline number on this device for today (Dubai time): L1, L2, ... */
export function nextLocalNo(): number {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
  let n = 1;
  try {
    const v = JSON.parse(localStorage.getItem(NO_KEY) || "null");
    if (v && v.day === day) n = Number(v.n) + 1;
    localStorage.setItem(NO_KEY, JSON.stringify({ day, n }));
  } catch {}
  return n;
}

export function saveOrder(o: SavedOrder) {
  write([...read().filter((x) => x.ref !== o.ref), o]);
}
export function updateSaved(ref: string, patch: Partial<SavedOrder>) {
  write(read().map((x) => (x.ref === ref ? { ...x, ...patch } : x)));
}
/**
 * The order could not get through: from now on it is an offline order (recorded at the price shown,
 * on the day it was sold) and gets an offline number for its receipt.
 */
export function markOffline(ref: string): SavedOrder | undefined {
  const cur = read().find((x) => x.ref === ref);
  if (!cur) return undefined;
  if (cur.payload.offline && cur.localNo) return cur;
  const localNo = cur.localNo || nextLocalNo();
  const next = { ...cur, localNo, payload: { ...cur.payload, offline: true }, receipt: { ...cur.receipt, local_no: localNo } };
  write(read().map((x) => (x.ref === ref ? next : x)));
  return next;
}

export function removeSaved(ref: string) {
  write(read().filter((x) => x.ref !== ref));
}

/* Errors the database raised on purpose (bad order) vs. anything else (no connection, timeout,
   signed-out session, server down), which is worth trying again later. */
function refusedByDb(e: { code?: string; message?: string }) {
  const code = e.code ?? "";
  if (/not allowed/i.test(e.message ?? "")) return false; // session not ready: try again
  return code === "P0001" || /^2[23]/.test(code);
}

/**
 * Sends one saved order. "sent": it is in the database (now, or already from an earlier try) and
 * is taken off this device. "offline": still saved, try later. "refused": the database said no.
 */
export async function sendSaved(o: SavedOrder, timeoutMs = 10_000): Promise<SendResult> {
  const fresh = read().find((x) => x.ref === o.ref);
  if (!fresh) return { kind: "offline", error: "gone" }; // already sent by another tab
  updateSaved(o.ref, { busyUntil: Date.now() + timeoutMs + 5000 });
  const supabase = createClient();
  const placed = startPlacing(); // the print station on this device waits: this device prints its own receipt
  try {
    const { data, error } = await supabase
      .rpc("place_order", { p: fresh.payload })
      .abortSignal(AbortSignal.timeout(timeoutMs));
    if (error) {
      const refused = refusedByDb(error);
      updateSaved(o.ref, { busyUntil: 0, tries: fresh.tries + 1, error: error.message, stuck: refused });
      if (!refused) markOffline(o.ref);
      return refused ? { kind: "refused", error: error.message } : { kind: "offline", error: error.message };
    }
    const order = data as PlacedOrder;
    // Printed here already (offline, or the station on this device): never print it again.
    if (fresh.printed) markPrinted(order.id);
    sentIds.set(o.ref, order.id);
    removeSaved(o.ref);
    // Just joined the stamp card: one welcome message with their link (only if messages are set up).
    if (order.customer?.new) welcomeCustomer(order.customer.id).catch(() => undefined);
    // New stamps: update the card in their Apple / Google Wallet right away.
    else if (order.customer) walletNudge(order.customer.id).catch(() => undefined);
    let drawError: string | undefined;
    if (fresh.draw && fresh.draw.name.trim() && fresh.draw.phone.trim()) {
      const r = await supabase
        .rpc("enter_draw", { p_order: order.id, p_name: fresh.draw.name, p_phone: fresh.draw.phone })
        .abortSignal(AbortSignal.timeout(timeoutMs));
      if (r.error && !/draw_already/.test(r.error.message)) drawError = r.error.message;
    }
    return { kind: "sent", order, drawError };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    updateSaved(o.ref, { busyUntil: 0, tries: fresh.tries + 1, error: msg });
    markOffline(o.ref);
    return { kind: "offline", error: msg };
  } finally {
    placed();
  }
}

/* Saved orders sent from this page since it opened: their real order id. */
const sentIds = new Map<string, string>();
export function sentOrderId(ref: string) {
  return sentIds.get(ref);
}

let syncing = false;
/** Sends every saved order, oldest first. Stops at the first one that can't get through. */
export async function sendAllSaved(): Promise<{ sent: number; left: number }> {
  if (syncing) return { sent: 0, left: read().length };
  syncing = true;
  let sent = 0;
  try {
    const run = async () => {
      for (const o of read()) {
        if (o.stuck || (o.busyUntil ?? 0) > Date.now()) continue;
        const r = await sendSaved(o);
        if (r.kind === "sent") sent++;
        else if (r.kind === "offline") break;
      }
    };
    // One tab at a time sends (the POS can be open in more than one tab).
    const locks = (navigator as Navigator & { locks?: LockManager }).locks;
    if (locks) await locks.request("cups-offline-send", { ifAvailable: true }, (lock) => (lock ? run() : undefined));
    else await run();
  } finally {
    syncing = false;
  }
  return { sent, left: read().length };
}

/** Put a refused order back in line (after fixing what was wrong, e.g. the drawer). */
export function retrySaved(ref: string) {
  updateSaved(ref, { stuck: false, busyUntil: 0 });
}
