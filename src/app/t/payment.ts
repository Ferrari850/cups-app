import "server-only";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getIntent, toFils, ziinaReady } from "@/lib/ziina";
import { siteUrl } from "@/lib/messaging";
import { syncWallets } from "@/lib/wallet/sync";

export type UnpaidRow = { id: string; payment_ref: string | null; total: number | string; status: string };
export type PayCheck = "paid" | "waiting" | "failed" | "problem";

/**
 * Asks Ziina about a table order's payment and, when it completed for the right amount, places
 * the order (straight to the bar and kitchen). Called when the customer comes back from Ziina,
 * from Ziina's webhook and from the backup job. Safe to call any number of times.
 */
export async function confirmPayment(db: SupabaseClient, row: UnpaidRow): Promise<PayCheck> {
  if (!row.payment_ref || !ziinaReady()) return "waiting";
  if (row.status === "accepted") return "paid";
  // 'pending' = the customer switched to paying at the counter; a late Ziina payment still counts.
  if (row.status !== "unpaid" && row.status !== "pending") return "waiting";
  const intent = await getIntent(row.payment_ref).catch(() => null);
  if (!intent || intent.id !== row.payment_ref) return "waiting";
  if (intent.status === "failed" || intent.status === "canceled") return "failed";
  if (intent.status !== "completed") return "waiting";
  if (intent.currency_code !== "AED" || Number(intent.amount) !== toFils(Number(row.total))) {
    // Never happens with a page we made; if it does, a person looks at it.
    await db.from("table_orders").update({ status: "pending", problem: `amount ${intent.amount} fils`, paid_at: new Date().toISOString() }).eq("id", row.id).in("status", ["unpaid", "pending"]);
    return "problem";
  }
  const { data, error } = await db.rpc("table_order_paid", { p_id: row.id, p_ref: row.payment_ref, p_amount: Number(intent.amount) / 100 });
  if (error) return "waiting";
  const r = data as { problem?: string; customer?: { id?: string } | null } | null;
  if (r?.problem) return "problem";
  // The stamp card in the customer's Wallet shows the new stamps.
  const cid = r?.customer?.id;
  if (cid) after(async () => void (await syncWallets(await siteUrl(), [cid]).catch(() => undefined)));
  return "paid";
}

/** Backup: every unpaid online order of the last two hours (customer closed the page, webhook missed). */
export async function confirmRecent(db: SupabaseClient) {
  const since = new Date(Date.now() - 2 * 3600_000).toISOString();
  const { data } = await db
    .from("table_orders")
    .select("id, payment_ref, total, status")
    .eq("status", "unpaid")
    .not("payment_ref", "is", null)
    .gte("created_at", since)
    .limit(50);
  const out: Record<string, PayCheck> = {};
  for (const row of (data ?? []) as UnpaidRow[]) out[row.id] = await confirmPayment(db, row);
  return out;
}
