"use server";

import { normalizePhone } from "@/lib/customers";
import { createServiceClient } from "@/lib/supabase/server";
import { hereUrl, siteUrl, customerLink } from "@/lib/messaging";
import { checkCart, TABLE_ORDER_TTL_MS, type SentLine, type TableOrderView } from "@/lib/table-order";
import { createIntent, embedSrc, ziinaEmbed, ZIINA_MIN_AED } from "@/lib/ziina";
import { getTable, loadMenu, onlinePayment, validId } from "./data";
import { confirmPayment, type UnpaidRow } from "./payment";

export type SendInput = { lines: SentLine[]; phone?: string; note?: string; locale?: "en" | "ar"; pay?: "counter" | "online" };
export type SendResult =
  | { ok: true; id: string; total: number; payUrl?: string; embedUrl?: string }
  | { ok: false; error: "closed" | "empty" | "too_big" | "quantity" | "unavailable" | "options" | "phone" | "busy" | "failed" | "pay_unavailable" | "pay_failed"; name?: string };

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

  const online = input.pay === "online";
  if (online && (!onlinePayment(got.settings) || check.total < ZIINA_MIN_AED)) return { ok: false, error: "pay_unavailable" };

  const since = new Date(Date.now() - TABLE_ORDER_TTL_MS).toISOString();
  const { count } = await db
    .from("table_orders")
    .select("id", { count: "exact", head: true })
    .eq("table_id", table.id)
    .in("status", ["pending", "unpaid"])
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
      // Paying online: hidden from the POS until Ziina confirms the payment.
      ...(online ? { status: "unpaid", pay_method: "online" } : {}),
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "failed" };
  if (!online) return { ok: true, id: data.id, total: check.total };

  try {
    const pay = await newPayment(db, { id: data.id, total: check.total, table_label: table.label }, token, got.settings?.name, input.locale);
    return { ok: true, id: data.id, total: check.total, ...pay };
  } catch (e) {
    console.error("ziina payment intent", e);
    await db.from("table_orders").update({ status: "declined", problem: "payment page failed" }).eq("id", data.id);
    return { ok: false, error: "pay_failed" };
  }
}

type Db = ReturnType<typeof createServiceClient>;

/**
 * A Ziina payment for a table order: their page (the customer comes back to this table's page,
 * which checks the payment) and, when switched on, their payment box shown inside our page.
 */
async function newPayment(db: Db, o: { id: string; total: number; table_label: string }, token: string, cafe?: string | null, locale?: string) {
  // Back to the address the customer is on (old printed QR cards keep the old one).
  const here = await hereUrl();
  const back = `${here}/t/${token}?o=${o.id}`;
  const intent = await createIntent({
    aed: o.total,
    message: `${cafe || "CUPS"} · Table ${o.table_label}`,
    successUrl: back,
    cancelUrl: `${back}&c=1`,
    failureUrl: `${back}&c=1`,
  });
  if (!intent.redirect_url) throw new Error("no redirect_url");
  const embed = ziinaEmbed(new URL(here).hostname) && intent.embedded_url ? embedSrc(intent.embedded_url, locale === "ar" ? "ar" : "en") : null;
  const { error } = await db
    .from("table_orders")
    .update({ payment_ref: intent.id, payment_url: intent.redirect_url, payment_embed_url: embed })
    .eq("id", o.id);
  if (error) throw new Error(error.message);
  return { payUrl: intent.redirect_url, ...(embed ? { embedUrl: embed } : {}) };
}

/**
 * The last payment failed or was cancelled: a fresh one for the same order. Only when Ziina says
 * the old one is over, so an order is never paid twice.
 */
export async function retryPayment(token: string, id: string): Promise<{ payUrl: string; embedUrl?: string } | null> {
  if (!validId(id)) return null;
  const got = await getTable(token);
  if (!got || !onlinePayment(got.settings)) return null;
  const { db, table } = got;
  const { data: row } = await db.from("table_orders").select("id, table_id, table_label, payment_ref, total, status, locale, created_at").eq("id", id).maybeSingle();
  if (!row || row.table_id !== table.id || row.status !== "unpaid") return null;
  if (Date.now() - new Date(row.created_at).getTime() > TABLE_ORDER_TTL_MS) return null;
  if ((await confirmPayment(db, row as UnpaidRow)) !== "failed") return null;
  try {
    return await newPayment(db, { id: row.id, total: Number(row.total), table_label: row.table_label }, token, got.settings?.name, row.locale);
  } catch (e) {
    console.error("ziina payment retry", e);
    return null;
  }
}

/** Paying online didn't work out: send the same order to the counter instead (unless it got paid meanwhile). */
export async function payAtCounterInstead(id: string): Promise<boolean> {
  if (!validId(id)) return false;
  const db = createServiceClient();
  const { data: row } = await db.from("table_orders").select("id, payment_ref, total, status").eq("id", id).maybeSingle();
  if (!row || row.status !== "unpaid") return false;
  // Paid after all? Then it's already on its way to the bar and kitchen.
  const check = await confirmPayment(db, row as UnpaidRow);
  if (check === "paid" || check === "problem") return false;
  // Ziina's page stays known: if it still gets paid later, the order is placed as paid (payment.ts).
  const { error } = await db
    .from("table_orders")
    .update({ status: "pending", pay_method: "counter", created_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "unpaid");
  return !error;
}

/** Where the customer's table order is: waiting for payment, being made, ready, and their stamps. */
export async function tableOrderStatus(id: string): Promise<TableOrderView | null> {
  if (!validId(id)) return null;
  const db = createServiceClient();
  const { data: o } = await db
    .from("table_orders")
    .select("id, status, table_label, total, created_at, order_id, pay_method, payment_ref, payment_url, payment_embed_url, paid_at, problem")
    .eq("id", id)
    .maybeSingle();
  if (!o) return null;
  const old = Date.now() - new Date(o.created_at).getTime() > TABLE_ORDER_TTL_MS;
  if (o.status === "unpaid" && !old) {
    // Back from Ziina (or still paying): ask Ziina, and place the order if it is paid.
    const check = await confirmPayment(db, o as UnpaidRow);
    if (check === "paid" || check === "problem") return tableOrderStatus(id);
    return { status: "unpaid", table: o.table_label, total: Number(o.total), payUrl: o.payment_url, embedUrl: o.payment_embed_url, payFailed: check === "failed" };
  }
  const view: TableOrderView = { status: o.status, table: o.table_label, total: Number(o.total), paidOnline: !!o.paid_at };
  if (o.status === "pending" && o.paid_at && o.problem) view.paidProblem = true;
  else if ((o.status === "pending" || o.status === "unpaid") && old) view.status = "expired";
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
