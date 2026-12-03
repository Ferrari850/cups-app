"use server";

import { normalizePhone } from "@/lib/customers";
import { createServiceClient } from "@/lib/supabase/server";
import { siteUrl, customerLink } from "@/lib/messaging";
import { checkCart, TABLE_ORDER_TTL_MS, type SentLine, type TableOrderView } from "@/lib/table-order";
import { getTable, loadMenu, validId } from "./data";

export type SendInput = { lines: SentLine[]; phone?: string; note?: string; locale?: "en" | "ar" };
export type SendResult =
  | { ok: true; id: string; total: number }
  | { ok: false; error: "closed" | "empty" | "too_big" | "quantity" | "unavailable" | "options" | "phone" | "busy" | "failed"; name?: string };

/** Open table orders allowed per table at once, so a QR code can't flood the POS. */
const PER_TABLE = 4;

/**
 * A customer at a table sends their order. No login: the table's QR link is the key. The server
 * checks it against the live menu (sold out, prices, add-ons) and it waits at the POS until a
 * cashier takes the payment.
 */
export async function sendTableOrder(token: string, input: SendInput): Promise<SendResult> {
  const got = await getTable(token);
  if (!got?.open) return { ok: false, error: "closed" };
  const { db, table } = got;

  const menu = await loadMenu(); // fresh, not the cached copy: sold-out items must be refused now
  if (!menu) return { ok: false, error: "failed" };
  const check = checkCart(input?.lines ?? [], menu);
  if (!check.ok) return check;

  let phone: string | null = null;
  if (input.phone?.trim()) {
    phone = normalizePhone(input.phone);
    if (!phone) return { ok: false, error: "phone" };
  }

  const since = new Date(Date.now() - TABLE_ORDER_TTL_MS).toISOString();
  const { count } = await db
    .from("table_orders")
    .select("id", { count: "exact", head: true })
    .eq("table_id", table.id)
    .eq("status", "pending")
    .gte("created_at", since);
  if ((count ?? 0) >= PER_TABLE) return { ok: false, error: "busy" };

  const { data, error } = await db
    .from("table_orders")
    .insert({
      table_id: table.id,
      table_label: table.label,
      lines: check.lines,
      total: check.total,
      phone,
      note: input.note?.trim().slice(0, 200) || null,
      locale: input.locale === "ar" ? "ar" : "en",
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "failed" };
  return { ok: true, id: data.id, total: check.total };
}

/** Where the customer's table order is: waiting for payment, being made, ready, and their stamps. */
export async function tableOrderStatus(id: string): Promise<TableOrderView | null> {
  if (!validId(id)) return null;
  const db = createServiceClient();
  const { data: o } = await db
    .from("table_orders")
    .select("status, table_label, total, created_at, order_id")
    .eq("id", id)
    .maybeSingle();
  if (!o) return null;
  const view: TableOrderView = { status: o.status, table: o.table_label, total: Number(o.total) };
  if (o.status === "pending" && Date.now() - new Date(o.created_at).getTime() > TABLE_ORDER_TTL_MS) view.status = "expired";
  if (o.status !== "accepted" || !o.order_id) return view;

  const { data: order } = await db.from("orders").select("ticket_no, status, total, customer_id").eq("id", o.order_id).maybeSingle();
  if (!order) return view;
  view.ticket = order.ticket_no;
  view.stage = order.status;
  view.total = Number(order.total);
  if (order.customer_id) {
    const [{ data: c }, { data: s }, { data: ev }] = await Promise.all([
      db.from("customers").select("stamps, created_at, link_token").eq("id", order.customer_id).maybeSingle(),
      db.from("cafe_settings").select("stamps_per_reward").maybeSingle(),
      db.from("stamp_events").select("stamps").eq("order_id", o.order_id).eq("kind", "purchase"),
    ]);
    if (c) {
      // The card's private link only for a card this order created: someone typing another
      // person's number must never see that person's card.
      const fresh = new Date(c.created_at).getTime() >= new Date(o.created_at).getTime();
      view.card = {
        stamps: c.stamps,
        per: Number(s?.stamps_per_reward ?? 9),
        earned: (ev ?? []).reduce((n, e) => n + Number(e.stamps), 0),
        link: fresh ? customerLink(await siteUrl(), c.link_token) : null,
      };
    }
  }
  return view;
}
