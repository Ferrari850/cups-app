import "server-only";
import { unstable_cache } from "next/cache";
import { createServiceClient } from "@/lib/supabase/server";
import type { Channel, Settings } from "@/lib/pos";
import { ziinaReady } from "@/lib/ziina";
import { dineInChannel, driveChannel, priceOn, spotKind, type SpotKind, type TableMenu, type TableMenuGroup, type TableMenuItem } from "@/lib/table-order";

export type DiningTable = { id: string; label: string; token: string; active: boolean; kind: SpotKind };

/** Table links are 16 url-safe characters (migration 0016). Anything else is not looked up. */
export const validTableToken = (t: string) => /^[A-Za-z0-9_-]{8,64}$/.test(t);
export const validId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

/** The table behind a QR link and the cafe's settings. Server only (service role). */
export async function getTable(token: string) {
  if (!validTableToken(token)) return null;
  const db = createServiceClient();
  const [{ data: table, error }, { data: settings }] = await Promise.all([
    db.from("dining_tables").select("*").eq("token", token).maybeSingle(),
    db.from("cafe_settings").select("*").maybeSingle(),
  ]);
  if (error || !table) return null;
  const s = settings as (Settings & { table_ordering?: boolean; online_payment?: boolean }) | null;
  const spot: DiningTable = { id: table.id, label: table.label, token: table.token, active: !!table.active, kind: spotKind(table.kind) };
  return { db, table: spot, settings: s, open: spot.active && s?.table_ordering !== false };
}

/** Customers can pay on their phone: Ziina is set up (Vercel ZIINA_API_KEY) and the owner hasn't turned it off. */
export const onlinePayment = (s: { online_payment?: boolean } | null | undefined) => ziinaReady() && s?.online_payment !== false;

/**
 * The menu a QR code shows: items on sale with their price on the spot's channel (dine-in for a
 * table, drive-thru for the drive-thru), their add-ons, and best sellers.
 */
export async function loadMenu(kind: SpotKind = "table"): Promise<TableMenu | null> {
  const db = createServiceClient();
  const [ch, menu, fixed, groups, options, links, popular, optPrices] = await Promise.all([
    db.from("channels").select("*").order("sort"),
    db.from("menu_items").select("*").eq("active", true).order("category").order("sort").order("name"),
    db.from("channel_prices").select("menu_item_id, channel_id, price"),
    db.from("modifier_groups").select("id, name, name_ar, min_select, max_select, sort").order("sort").order("name"),
    db.from("modifier_options").select("*").eq("active", true).order("sort").order("name"),
    db.from("menu_item_modifier_groups").select("menu_item_id, group_id"),
    db.rpc("popular_menu_items", { p_days: 30 }),
    db.from("modifier_option_prices").select("option_id, channel_id, price"),
  ]);
  const channel = (kind === "drive_thru" ? driveChannel : dineInChannel)((ch.data ?? []) as Channel[]);
  if (!channel || menu.error) return null;

  const fixedBy = new Map<string, number>();
  for (const f of fixed.data ?? []) if (f.channel_id === channel.id) fixedBy.set(f.menu_item_id, Number(f.price));
  // Add-ons with their own dine-in price; add-ons only for other channels (Talabat deals) are left out.
  const optFixed = new Map<string, number>();
  for (const p of optPrices.error ? [] : optPrices.data ?? []) if (p.channel_id === channel.id) optFixed.set(p.option_id, Number(p.price));
  const tableOptions = (options.data ?? []).filter((o) => !o.channel_only || optFixed.has(o.id));
  const offered = new Set(tableOptions.map((o) => o.group_id));
  const groupsBy = new Map<string, string[]>();
  for (const l of (links.data ?? []).filter((x) => offered.has(x.group_id))) groupsBy.set(l.menu_item_id, [...(groupsBy.get(l.menu_item_id) ?? []), l.group_id]);

  const items: TableMenuItem[] = [];
  for (const m of menu.data ?? []) {
    const price = priceOn(m.selling_price == null ? null : Number(m.selling_price), fixedBy.get(m.id), channel);
    if (price == null) continue; // no price yet: not offered to customers
    items.push({
      id: m.id,
      name: m.name,
      name_ar: m.name_ar,
      category: m.category,
      price,
      image_url: m.image_url ?? null,
      sold_out: !!m.sold_out,
      station: m.station === "kitchen" ? "kitchen" : "bar",
      groups: groupsBy.get(m.id) ?? [],
    });
  }
  const used = new Set(items.flatMap((i) => i.groups));
  const modGroups: TableMenuGroup[] = (groups.data ?? [])
    .filter((g) => used.has(g.id))
    .map((g) => ({
      id: g.id,
      name: g.name,
      name_ar: g.name_ar,
      min_select: Number(g.min_select ?? 0),
      max_select: Number(g.max_select ?? 1),
      options: tableOptions
        .filter((o) => o.group_id === g.id)
        .map((o) => ({ id: o.id, name: o.name, name_ar: o.name_ar, price: priceOn(Number(o.price_delta), optFixed.get(o.id), channel) ?? 0 })),
    }));
  const onSale = new Set(items.filter((i) => !i.sold_out).map((i) => i.id));
  const top = ((popular.data ?? []) as { menu_item_id: string }[]).map((p) => p.menu_item_id).filter((id) => onSale.has(id));
  return { channelId: channel.id, items, groups: modGroups, popular: top };
}

/** The menu for showing: kept for a minute so a busy hour doesn't ask the database on every scan. */
export const cachedMenu = unstable_cache(loadMenu, ["table-menu"], { revalidate: 60, tags: ["table-menu"] });
