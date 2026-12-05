/**
 * Dine-in ordering by QR code (migration 0016): the menu a table sees, the cart, its price and the
 * checks the server runs before a table order reaches the POS. Shared by the table page, its server
 * action and the POS. Prices follow the dine-in channel, exactly like the POS (lib/pos.ts).
 */
import { channelPrice, type Channel } from "./pos";

export type TableMenuOption = { id: string; name: string; name_ar: string | null; price: number };
export type TableMenuGroup = { id: string; name: string; name_ar: string | null; min_select: number; max_select: number; options: TableMenuOption[] };
export type TableMenuItem = {
  id: string;
  name: string;
  name_ar: string | null;
  category: string | null;
  price: number;
  image_url: string | null;
  sold_out: boolean;
  station: "bar" | "kitchen";
  groups: string[];
};
export type TableMenu = {
  channelId: string;
  items: TableMenuItem[];
  groups: TableMenuGroup[];
  /** Best sellers first (ids), for "Popular" and "Goes well with". */
  popular: string[];
};

/** One line of the customer's order. */
export type CartLine = { key: string; item: string; options: string[]; qty: number; note: string };
/** What the browser sends: a cart line without its local key. */
export type SentLine = { menu_item_id: string; qty: number; options: string[]; note?: string; unit_price?: number };

export const MAX_LINES = 30;
export const MAX_QTY = 20;
/** A table order not opened at the POS within this time is treated as expired. */
export const TABLE_ORDER_TTL_MS = 3 * 3600_000;

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Where a QR code stands: a table inside, or the drive-thru (lane, menu board or parking spot). */
export type SpotKind = "table" | "drive_thru";
export const spotKind = (k: unknown): SpotKind => (k === "drive_thru" ? "drive_thru" : "table");

/** The channel drive-thru QR orders are priced with: Drive-thru, else the first one that asks for the car. */
export function driveChannel<C extends Pick<Channel, "code" | "needs_car" | "is_app" | "active">>(channels: C[]): C | null {
  const live = channels.filter((c) => c.active);
  return live.find((c) => c.code === "drive_thru") ?? live.find((c) => c.needs_car && !c.is_app) ?? null;
}

/** Car plates as the POS keeps them: capitals, single spaces, 2 to 12 letters and digits. */
export function normalizePlate(v: unknown): string | null {
  const s = String(v ?? "").toUpperCase().replace(/\s+/g, " ").trim();
  return /^[\p{L}\p{N}][\p{L}\p{N} -]{0,14}$/u.test(s) && s.replace(/[^\p{L}\p{N}]/gu, "").length >= 2 ? s : null;
}

/** The channel table orders are priced with: Walk-in (inside the cafe), else the first plain one. */
export function dineInChannel<C extends Pick<Channel, "code" | "needs_car" | "is_app" | "active">>(channels: C[]): C | null {
  const live = channels.filter((c) => c.active);
  return live.find((c) => c.code === "walk_in") ?? live.find((c) => !c.needs_car && !c.is_app) ?? null;
}

/** Item price on a channel: its fixed channel price, else the base price with the channel's rule. */
export function priceOn(base: number | null, fixed: number | undefined, ch: Pick<Channel, "price_multiplier" | "round_to">) {
  return fixed ?? channelPrice(base, ch);
}

/** Price of one portion with its options. */
export function unitPrice(item: TableMenuItem, options: string[], optById: Map<string, TableMenuOption>) {
  return r2(item.price + options.reduce((s, o) => s + (optById.get(o)?.price ?? 0), 0));
}

export function optionIndex(groups: TableMenuGroup[]) {
  const m = new Map<string, TableMenuOption & { group: string }>();
  for (const g of groups) for (const o of g.options) m.set(o.id, { ...o, group: g.id });
  return m;
}

/** Groups of an item that still need a pick (min_select not reached). */
export function missingGroups(item: TableMenuItem, options: string[], groups: TableMenuGroup[]) {
  return groups.filter((g) => item.groups.includes(g.id) && options.filter((o) => g.options.some((x) => x.id === o)).length < g.min_select);
}

export type CartCheck =
  | { ok: true; total: number; lines: SentLine[] }
  | { ok: false; error: "empty" | "too_big" | "quantity" | "unavailable" | "options"; name?: string };

/**
 * The server's check of a cart against the live menu: items on sale with a price, options that
 * belong to the item, picks within each group's limits, sensible quantities. Returns the total.
 */
export function checkCart(lines: SentLine[], menu: TableMenu): CartCheck {
  if (!Array.isArray(lines) || lines.length === 0) return { ok: false, error: "empty" };
  if (lines.length > MAX_LINES) return { ok: false, error: "too_big" };
  const items = new Map(menu.items.map((i) => [i.id, i]));
  const opts = optionIndex(menu.groups);
  let total = 0;
  const clean: SentLine[] = [];
  for (const l of lines) {
    const qty = Number(l?.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return { ok: false, error: "quantity" };
    const item = items.get(String(l?.menu_item_id));
    if (!item || item.sold_out) return { ok: false, error: "unavailable", name: item?.name };
    const options = [...new Set(Array.isArray(l.options) ? l.options.map(String) : [])];
    for (const o of options) {
      const opt = opts.get(o);
      if (!opt || !item.groups.includes(opt.group)) return { ok: false, error: "options", name: item.name };
    }
    for (const g of menu.groups) {
      if (!item.groups.includes(g.id)) continue;
      const n = options.filter((o) => opts.get(o)?.group === g.id).length;
      if (n < g.min_select || n > g.max_select) return { ok: false, error: "options", name: item.name };
    }
    const price = unitPrice(item, options, opts);
    total += price * qty;
    const note = typeof l.note === "string" ? l.note.trim().slice(0, 120) : "";
    // unit_price: what the customer saw and, when paying online, paid (the sale keeps it).
    clean.push({ menu_item_id: item.id, qty, options: options.sort(), ...(note ? { note } : {}), unit_price: price });
  }
  return { ok: true, total: r2(total), lines: clean };
}

/**
 * "Goes well with": a drink for a food-only order, something to eat for a drinks-only order,
 * otherwise more best sellers. Never something already in the cart, sold out or needing a pick.
 */
export function pairings(cart: Pick<CartLine, "item">[], menu: TableMenu, max = 3): TableMenuItem[] {
  if (!cart.length) return [];
  const items = new Map(menu.items.map((i) => [i.id, i]));
  const inCart = new Set(cart.map((l) => l.item));
  const stations = new Set(cart.map((l) => items.get(l.item)?.station).filter(Boolean));
  const want = stations.size === 1 ? (stations.has("bar") ? "kitchen" : "bar") : null;
  const ranked = [...menu.popular.map((id) => items.get(id)).filter((i): i is TableMenuItem => !!i), ...menu.items];
  const out: TableMenuItem[] = [];
  for (const it of ranked) {
    if (out.length >= max) break;
    if (inCart.has(it.id) || it.sold_out || out.includes(it)) continue;
    if (want && it.station !== want) continue;
    out.push(it);
  }
  return out;
}

/** The customer's view of their table order. */
export type TableOrderView = {
  /** unpaid: chose to pay online and hasn't (yet). */
  status: "unpaid" | "pending" | "accepted" | "declined" | "expired";
  /** Paying online: Ziina's page to pay (again), and whether the last try failed or was cancelled. */
  payUrl?: string | null;
  /** Ziina's payment box to show inside the page (embedded checkout), when switched on. */
  embedUrl?: string | null;
  payFailed?: boolean;
  /** Paid online but the order couldn't be sent by itself: staff will sort it out. */
  paidProblem?: boolean;
  paidOnline?: boolean;
  /** A drive-thru order (the spot is in `table`). */
  drive?: boolean;
  table: string;
  total: number;
  ticket?: number;
  /** Where the made order is: incoming, preparing, ready, done (handed over) or cancelled. */
  stage?: string;
  card?: { stamps: number; per: number; earned: number; link: string | null };
};
