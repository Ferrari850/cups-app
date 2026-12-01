"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getSession, requireManager } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/server";
import { customerLink, messagingReady, sendCustomerMessage, siteUrl } from "@/lib/messaging";
import type { CustomerCard, FoundCustomer } from "@/lib/customers";
import { syncWallets } from "@/lib/wallet/sync";

export type OrderInput = {
  channel_id: string;
  lines: { menu_item_id: string; qty: number; options: string[]; note?: string }[];
  payments: { method: "cash" | "card" | "app"; amount: number }[];
  car_plate?: string;
  car_color?: string;
  parking_spot?: string;
  customer_name?: string;
  customer_phone?: string;
  external_ref?: string;
  notes?: string;
};

export type PlacedOrder = { id: string; ticket_no: number; invoice_no: number; total: number };

/** Sends the order to the database, which prices it, takes stock out and records the payment. */
export async function placeOrder(
  input: OrderInput,
  draw?: { name: string; phone: string },
): Promise<{ ok: true; order: PlacedOrder; drawError?: string } | { ok: false; error: string }> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("place_order", { p: input });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/orders");
  const order = data as PlacedOrder;
  // Prize draw details taken on the payment screen: entered straight away, before any receipt prints.
  if (draw && draw.name.trim() && draw.phone.trim()) {
    const res = await supabase.rpc("enter_draw", { p_order: order.id, p_name: draw.name, p_phone: draw.phone });
    if (res.error) return { ok: true, order, drawError: res.error.message };
    revalidatePath("/draw");
  }
  return { ok: true, order };
}

export type PastOrder = {
  id: string;
  created_at: string;
  customer_name: string | null;
  car_color: string | null;
  lines: { menu_item_id: string | null; name: string; name_ar: string | null; qty: number; modifiers: { id: string }[] }[];
};

/** "Your usual?": the last 3 orders for a car plate. */
export async function lookupPlate(plate: string): Promise<PastOrder[]> {
  const { supabase } = await getSession();
  const p = plate.trim().toUpperCase();
  if (p.length < 2) return [];
  const { data } = await supabase.rpc("plate_history", { p_plate: p });
  return (data ?? []) as PastOrder[];
}

export async function setSoldOut(id: string, soldOut: boolean) {
  const { supabase } = await requireManager();
  await supabase.from("menu_items").update({ sold_out: soldOut }).eq("id", id);
  revalidatePath("/pos");
}

/** Prize draw: the customer chose to give their name and phone for this paid order. */
export async function enterDraw(orderId: string, name: string, phone: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { supabase } = await getSession();
  const { error } = await supabase.rpc("enter_draw", { p_order: orderId, p_name: name, p_phone: phone });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/draw");
  return { ok: true };
}

/* ---------------------------------------------------------------- Stamp card */

/** Looks a customer up by phone. The order adds them if they are new. */
export async function findCustomer(phone: string): Promise<{ ok: true; customer: FoundCustomer } | { ok: false; error: string }> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("pos_find_customer", { p_phone: phone });
  if (error) return { ok: false, error: error.message };
  return { ok: true, customer: data as FoundCustomer };
}

/** The customer's private link, shown as a QR code on the done screen. */
export async function customerQrLink(customerId: string): Promise<string | null> {
  const { supabase } = await getSession();
  const { data } = await supabase.rpc("pos_customer_link", { p_customer: customerId });
  return data ? customerLink(await siteUrl(), data as string) : null;
}

/** Owner or manager gives bonus stamps from the POS. */
export async function giveBonusStamps(customerId: string, stamps: number): Promise<{ ok: true; card: CustomerCard } | { ok: false; error: string }> {
  const { supabase } = await requireManager();
  const { data, error } = await supabase.rpc("give_stamps", { p_customer: customerId, p_stamps: stamps, p_note: "POS bonus" });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/customers");
  walletSoon(customerId);
  return { ok: true, card: data as CustomerCard };
}

/** Sends this customer's new card to their Wallet after the response (the every-minute job is the backup). */
function walletSoon(customerId: string) {
  after(async () => {
    await syncWallets(await siteUrl(), [customerId]).catch(() => undefined);
  });
}

/** After a sale with a stamp card: update the card in the customer's Wallet now. */
export async function walletNudge(customerId: string): Promise<void> {
  await getSession(); // signed-in staff only
  walletSoon(customerId);
}

/** A customer who just joined gets one welcome message with their link (if messages are set up). */
export async function welcomeCustomer(customerId: string): Promise<void> {
  await getSession(); // signed-in staff only
  if (!messagingReady()) return;
  const db = createServiceClient();
  const [{ data: c }, { data: s }] = await Promise.all([
    db.from("customers").select("id, phone, name, locale, link_token, welcomed_at").eq("id", customerId).maybeSingle(),
    db.from("cafe_settings").select("name").maybeSingle(),
  ]);
  if (!c || c.welcomed_at) return;
  // Marked first, so two tabs never welcome the same customer twice.
  const { data: claimed } = await db.from("customers").update({ welcomed_at: new Date().toISOString() }).eq("id", c.id).is("welcomed_at", null).select("id");
  if (!claimed?.length) return;
  const r = await sendCustomerMessage(c.id, {
    to: c.phone,
    kind: "welcome",
    name: c.name,
    link: customerLink(await siteUrl(), c.link_token),
    locale: c.locale === "ar" ? "ar" : "en",
    cafe: s?.name ?? "CUPS",
  });
  if (r.status !== "sent") await db.from("customers").update({ welcomed_at: null }).eq("id", c.id);
}
