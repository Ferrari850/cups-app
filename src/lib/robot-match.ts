/**
 * Delivery robot: match an order read from a delivery app's screen (Talabat, Beanz, Falik) to the
 * menu. Pure functions, no server code, so they are tested in tests/unit/robot-match.test.ts.
 *
 * An order is placed by itself only when it is sure: every item and add-on matched by its exact
 * name (English or Arabic) or by a name a person matched before (an alias), the whole order was on
 * the screen, and the app's total equals ours. Anything else waits in the POS for a person.
 */
import { channelPrice, type Channel } from "./pos";

export type ReadAddon = { name: string; price: number | null; option_id?: string | null };
export type ReadItem = {
  name: string;
  qty: number;
  /** The line's price in the app (all units, with add-ons), when shown. */
  line_total: number | null;
  addons: ReadAddon[];
  note: string | null;
  /** Shown as free in the app (Beanz reward drink). */
  free: boolean;
  /** Claude's guess from the menu list. A guess is never placed without a person. */
  menu_item_id?: string | null;
};
export type ReadOrder = {
  is_order: boolean;
  order_no: string | null;
  status: "new" | "accepted" | "preparing" | "ready" | "done" | "cancelled" | "unknown";
  customer_name: string | null;
  items: ReadItem[];
  /** Sum of the items before delivery fee and discounts, as the app shows it. */
  items_total: number | null;
  /** The whole order list was on the screen (not cut off by scrolling). */
  complete: boolean;
  notes: string | null;
};

export type MenuOption = {
  id: string;
  name: string;
  name_ar: string | null;
  price_delta: number;
  prices?: Record<string, number>;
  channel_only?: boolean;
};
export type MenuGroup = { id: string; options: MenuOption[] };
export type MenuEntry = {
  id: string;
  name: string;
  name_ar: string | null;
  category: string | null;
  selling_price: number | null;
  fixed: Record<string, number>;
  groups: string[];
};
export type Alias = { kind: "item" | "option" | "note"; source: string; menu_item_id: string | null; option_id: string | null };

export type MatchedAddon = { source: string; price: number | null; option_id: string | null; sure: boolean; note?: boolean };
export type MatchedLine = {
  source: string;
  qty: number;
  menu_item_id: string | null;
  sure: boolean;
  options: string[];
  addons: MatchedAddon[];
  note: string | null;
  app_reward: boolean;
  line_total: number | null;
};

export type Reason =
  | "not_complete"
  | "no_items"
  | "item_unmatched"
  | "option_unmatched"
  | "total_differs"
  | "no_total"
  | "free_not_allowed"
  | "auto_off"
  | "cancelled"
  | "place_failed";

export type MatchResult = { lines: MatchedLine[]; ourTotal: number; reasons: Reason[]; sure: boolean };

/** Lower case, Arabic letters unified, punctuation dropped, single spaces: "Iced  Latte!" = "iced latte". */
export function normName(s: string | null | undefined) {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[ً-ْـ]/g, "") // Arabic vowel marks and tatweel
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Screen text with what changes every second taken out (clocks, "3 min ago", countdowns), so the
 * same order screen is recognised as already read.
 */
export function screenKey(text: string) {
  return text
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\s*(am|pm|ص|م)?/gi, "")
    .replace(/\d+\s*(s|sec|secs|seconds?|m|min|mins|minutes?|h|hr|hrs|hours?|ثانية|ثوان|دقيقة|دقائق|ساعة|ساعات)\b(\s*ago)?/gi, "")
    .replace(/(منذ|قبل)\s*\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function unique<T>(list: T[]): T | null {
  return list.length === 1 ? list[0] : null;
}

/** The order's lines matched to the menu, our total for them on this channel, and what is unsure. */
export function matchOrder(
  order: ReadOrder,
  ctx: {
    channel: Pick<Channel, "id" | "price_multiplier" | "round_to" | "app_rewards">;
    menu: MenuEntry[];
    groups: MenuGroup[];
    aliases: Alias[];
  },
): MatchResult {
  const reasons = new Set<Reason>();
  const byId = new Map(ctx.menu.map((m) => [m.id, m]));
  const groupById = new Map(ctx.groups.map((g) => [g.id, g]));
  const itemAlias = new Map<string, string>();
  const optionAlias = new Map<string, string>();
  const noteAlias = new Set<string>();
  for (const a of ctx.aliases) {
    if (a.kind === "item" && a.menu_item_id) itemAlias.set(a.source, a.menu_item_id);
    if (a.kind === "option" && a.option_id) optionAlias.set(a.source, a.option_id);
    if (a.kind === "note") noteAlias.add(a.source);
  }

  const lines: MatchedLine[] = [];
  let ourTotal = 0;

  for (const it of order.items) {
    const key = normName(it.name);
    let item: MenuEntry | null = null;
    let sure = false;
    const aliased = itemAlias.get(key);
    if (aliased && byId.has(aliased)) {
      item = byId.get(aliased)!;
      sure = true;
    } else {
      item = unique(ctx.menu.filter((m) => normName(m.name) === key || (m.name_ar && normName(m.name_ar) === key)));
      sure = !!item;
      if (!item && it.menu_item_id && byId.has(it.menu_item_id)) item = byId.get(it.menu_item_id)!;
    }
    if (!sure) reasons.add("item_unmatched");

    const opts = item ? item.groups.flatMap((g) => groupById.get(g)?.options ?? []) : [];
    const optById = new Map(opts.map((o) => [o.id, o]));
    const addons: MatchedAddon[] = it.addons.map((a) => {
      const k = normName(a.name);
      const al = optionAlias.get(k);
      if (al && optById.has(al)) return { source: a.name, price: a.price, option_id: al, sure: true };
      if (noteAlias.has(k)) return { source: a.name, price: a.price, option_id: null, sure: true, note: true };
      const exact = unique(opts.filter((o) => normName(o.name) === k || (o.name_ar && normName(o.name_ar) === k)));
      if (exact) return { source: a.name, price: a.price, option_id: exact.id, sure: true };
      const guess = a.option_id && optById.has(a.option_id) ? a.option_id : null;
      return { source: a.name, price: a.price, option_id: guess, sure: false };
    });
    if (addons.some((a) => !a.sure)) reasons.add("option_unmatched");

    const appReward = it.free && !!ctx.channel.app_rewards;
    if (it.free && !ctx.channel.app_rewards) reasons.add("free_not_allowed");
    const qty = Math.max(1, Math.min(99, Math.round(it.qty || 1)));
    const options = addons.filter((a) => a.option_id && !a.note).map((a) => a.option_id!);
    const notes = [it.note?.trim(), ...addons.filter((a) => a.note).map((a) => a.source)].filter(Boolean);

    if (item) {
      const base = appReward ? 0 : (item.fixed[ctx.channel.id] ?? channelPrice(item.selling_price, ctx.channel) ?? 0);
      const extra = options.reduce((s, id) => {
        const o = optById.get(id)!;
        return s + (o.prices?.[ctx.channel.id] ?? channelPrice(o.price_delta, ctx.channel) ?? 0);
      }, 0);
      ourTotal += (base + extra) * qty;
    }

    lines.push({
      source: it.name,
      qty,
      menu_item_id: item?.id ?? null,
      sure,
      options,
      addons,
      note: notes.length ? notes.join(" · ").slice(0, 200) : null,
      app_reward: appReward,
      line_total: it.line_total,
    });
  }

  ourTotal = Math.round(ourTotal * 100) / 100;
  if (!order.items.length) reasons.add("no_items");
  if (!order.complete) reasons.add("not_complete");
  const appTotal = appItemsTotal(order);
  if (appTotal == null) reasons.add("no_total");
  else if (Math.abs(appTotal - ourTotal) > 0.5) reasons.add("total_differs");
  if (order.status === "cancelled") reasons.add("cancelled");

  return { lines, ourTotal, reasons: [...reasons], sure: reasons.size === 0 };
}

/** The app's total for the items: the one it shows, or the sum of its line prices when all are shown. */
export function appItemsTotal(order: Pick<ReadOrder, "items_total" | "items">) {
  if (order.items_total != null) return Math.round(order.items_total * 100) / 100;
  if (order.items.length && order.items.every((i) => i.line_total != null)) {
    return Math.round(order.items.reduce((s, i) => s + (i.line_total ?? 0), 0) * 100) / 100;
  }
  return null;
}

/** The order number the way it is stored: the app's own number without spaces or a leading "#". */
export function cleanOrderNo(s: string | null | undefined) {
  const v = (s ?? "").replace(/^[#\s]+/, "").replace(/\s+/g, "").slice(0, 40);
  return v.length >= 3 ? v : null;
}
