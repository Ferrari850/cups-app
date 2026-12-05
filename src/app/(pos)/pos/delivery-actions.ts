"use server";

import { getSession } from "@/lib/session";
import { learnFrom } from "@/lib/robot";

export type ReviewedLine = {
  source: string;
  menu_item_id: string;
  qty: number;
  options: string[];
  note: string | null;
  app_reward: boolean;
  addons: { source: string; option_id: string | null; note?: boolean }[];
};

/**
 * Staff checked a delivery order the robot wasn't sure about: make it, and remember the names they
 * matched so the robot enters them by itself next time. Any staff member at the POS may do it
 * (the database checks the login).
 */
export async function makeDeliveryOrder(id: string, lines: ReviewedLine[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const { supabase } = await getSession();
  if (!lines.length || lines.some((l) => !l.menu_item_id)) return { ok: false, error: "unmatched_line" };
  const clean = lines.map((l) => ({
    menu_item_id: l.menu_item_id,
    qty: Math.max(1, Math.min(99, Math.round(l.qty) || 1)),
    options: l.options.filter(Boolean),
    note: l.note?.slice(0, 200) ?? null,
    app_reward: !!l.app_reward,
  }));
  const learn = learnFrom(lines.map((l) => ({ source: l.source, menu_item_id: l.menu_item_id, addons: l.addons })));
  const { error } = await supabase.rpc("delivery_order_place", { p_id: id, p_lines: clean, p_learn: learn });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function ignoreDeliveryOrder(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { supabase } = await getSession();
  const { error } = await supabase.rpc("delivery_order_ignore", { p_id: id });
  return error ? { ok: false, error: error.message } : { ok: true };
}
