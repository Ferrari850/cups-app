import "server-only";
import { createHash, randomBytes } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod/v4";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanOrderNo, matchOrder, normName, screenKey, type Alias, type MenuEntry, type MenuGroup, type ReadOrder, type Reason } from "./robot-match";

/**
 * Delivery robot, server side. The Cups Robot app on the shop's Android tablet sends what the
 * Talabat, Beanz or Falik partner app shows; this reads it with Claude, matches it to the menu and
 * places the order, or leaves it in the POS for a person (see migration 0022).
 */

/** The model that reads order screens. ROBOT_MODEL in Vercel overrides it. */
const MODEL = process.env.ROBOT_MODEL || "claude-opus-5-5";
/** Most screens read with Claude in one day, so a stuck tablet can't run up a bill. */
const DAILY_READS = Number(process.env.ROBOT_DAILY_READS || 1500);
export const ROBOT_CHANNELS = ["talabat", "beanz", "falik"] as const;
export type RobotChannel = (typeof ROBOT_CHANNELS)[number];

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");
export const newPairCode = () => String(100000 + (randomBytes(4).readUInt32BE(0) % 900000));

type Db = SupabaseClient;
export type Device = { id: string; name: string; active: boolean };

/** The tablet sending this request, from its "Authorization: Bearer <token>" header. */
export async function deviceFromRequest(db: Db, req: Request): Promise<Device | null> {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (token.length < 20) return null;
  const { data } = await db.from("robot_devices").select("id, name, active").eq("token_hash", hashToken(token)).maybeSingle();
  return data && data.active ? (data as Device) : null;
}

const OrderSchema = z.object({
  is_order: z.boolean().describe("true only if the screen shows ONE order's details with its items. false for lists of many orders, menus, settings, log-in screens"),
  order_no: z.string().nullable().describe("The app's order number or order ID exactly as shown, without '#'. null if not shown"),
  status: z.enum(["new", "accepted", "preparing", "ready", "done", "cancelled", "unknown"]).describe("The order's status as shown"),
  customer_name: z.string().nullable(),
  items: z.array(
    z.object({
      name: z.string().describe("Item name exactly as the app shows it"),
      qty: z.number().describe("Quantity, 1 if not shown"),
      line_total: z.number().nullable().describe("Price shown for this line (all units, including its add-ons), in AED. null if not shown"),
      addons: z.array(
        z.object({
          name: z.string().describe("Add-on / option / choice exactly as shown (e.g. 'Oat milk', 'Extra shot')"),
          price: z.number().nullable().describe("Its extra price in AED, 0 if free, null if not shown"),
          option_id: z.string().nullable().describe("id from the add-on list if it is clearly the same add-on, else null"),
        }),
      ),
      note: z.string().nullable().describe("The customer's special request for this item, if any"),
      free: z.boolean().describe("true if the item is shown as free / reward / AED 0"),
      menu_item_id: z.string().nullable().describe("id from the menu list if it is clearly the same item, else null"),
    }),
  ),
  items_total: z.number().nullable().describe("Subtotal of the items before delivery fee, service fee and discounts, in AED. null if not shown"),
  complete: z.boolean().describe("false if the item list looks cut off (scrolls further, 'and 2 more', a total that the visible lines don't reach)"),
  notes: z.string().nullable().describe("Anything a person should check"),
});

const SYSTEM = `You read the screen of a delivery app's partner (restaurant) app at a cafe in Dubai. The text comes from Android's screen reader, in screen order, one element per line; it can be in English, Arabic or both.
Extract the one order shown. Prices are in AED. Read Arabic-Indic digits (٠١٢٣٤٥٦٧٨٩) as ordinary digits.
Never invent items, add-ons or prices: only what is on the screen. Words like "Add-ons", "Extras", "Choice of" are headings, not items.
If the screen is a list of several orders, a menu, or anything other than one order's details, set is_order to false.`;

/** What the screen shows, read by Claude. */
export async function readOrderScreen(text: string, menu: MenuEntry[], groups: (MenuGroup & { name: string })[]): Promise<ReadOrder> {
  const client = new Anthropic();
  const menuList = menu.map((m) => `${m.id} | ${m.name}${m.name_ar ? ` | ${m.name_ar}` : ""}`).join("\n");
  const optionList = groups
    .flatMap((g) => g.options.map((o) => `${o.id} | ${o.name}${o.name_ar ? ` | ${o.name_ar}` : ""} | ${g.name}`))
    .join("\n");
  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: [
      { type: "text", text: SYSTEM },
      // The menu changes rarely: cached, so each screen only pays for its own text.
      { type: "text", text: `Menu (id | name | arabic name):\n${menuList}\n\nAdd-ons (id | name | arabic name | group):\n${optionList}`, cache_control: { type: "ephemeral" } },
    ],
    messages: [{ role: "user", content: `Screen text:\n${text.slice(0, 12000)}` }],
    output_config: { format: betaZodOutputFormat(OrderSchema), effort: "low" },
  });
  if (response.stop_reason === "refusal") throw new Error("The reader declined this screen.");
  if (!response.parsed_output) throw new Error("Could not understand the reader's answer.");
  return response.parsed_output;
}

export type IngestResult =
  | { ok: true; result: "seen" | "not_order" | "limit" | "unchanged" | "placed" | "review" | "updated" | "cancelled_after"; id?: string }
  | { ok: false; error: string };

/** The menu and add-ons as the robot matches them. */
async function loadMenu(db: Db) {
  const [menu, fixed, groups, options, links, optPrices] = await Promise.all([
    db.from("menu_items").select("id, name, name_ar, category, selling_price").eq("active", true),
    db.from("channel_prices").select("menu_item_id, channel_id, price"),
    db.from("modifier_groups").select("id, name"),
    db.from("modifier_options").select("id, group_id, name, name_ar, price_delta, channel_only").eq("active", true),
    db.from("menu_item_modifier_groups").select("menu_item_id, group_id"),
    db.from("modifier_option_prices").select("option_id, channel_id, price"),
  ]);
  const fixedBy = new Map<string, Record<string, number>>();
  for (const f of fixed.data ?? []) fixedBy.set(f.menu_item_id, { ...(fixedBy.get(f.menu_item_id) ?? {}), [f.channel_id]: Number(f.price) });
  const optPricesBy = new Map<string, Record<string, number>>();
  for (const p of optPrices.data ?? []) optPricesBy.set(p.option_id, { ...(optPricesBy.get(p.option_id) ?? {}), [p.channel_id]: Number(p.price) });
  const groupsBy = new Map<string, string[]>();
  for (const l of links.data ?? []) groupsBy.set(l.menu_item_id, [...(groupsBy.get(l.menu_item_id) ?? []), l.group_id]);
  const entries: MenuEntry[] = (menu.data ?? []).map((m) => ({
    id: m.id,
    name: m.name,
    name_ar: m.name_ar,
    category: m.category,
    selling_price: m.selling_price == null ? null : Number(m.selling_price),
    fixed: fixedBy.get(m.id) ?? {},
    groups: groupsBy.get(m.id) ?? [],
  }));
  const groupList = (groups.data ?? []).map((g) => ({
    id: g.id,
    name: g.name,
    options: (options.data ?? [])
      .filter((o) => o.group_id === g.id)
      .map((o) => ({ id: o.id, name: o.name, name_ar: o.name_ar, price_delta: Number(o.price_delta), prices: optPricesBy.get(o.id) ?? {}, channel_only: !!o.channel_only })),
  }));
  return { entries, groupList };
}

/** Tell the owner and managers (the bell in the app). */
async function notifyManagers(db: Db, title: string, body: string) {
  const { data } = await db.from("profiles").select("id").in("role", ["owner", "manager"]).eq("active", true);
  if (data?.length) await db.from("notifications").insert(data.map((p) => ({ user_id: p.id, kind: "delivery", title, body, link: "/pos" })));
}

/**
 * One screen from the tablet. Reads it (once per distinct screen), keeps one row per app order
 * number, and places the order when it is sure. Uses the service-role client: the tablet has no
 * staff login, the caller checked its token.
 */
export async function ingestScreen(db: Db, device: Device, channelCode: RobotChannel, text: string): Promise<IngestResult> {
  const clean = text.replace(/\r/g, "").trim();
  if (clean.length < 15 || !/\d/.test(clean)) return { ok: true, result: "not_order" };

  // The same screen again (the app redraws every few seconds): nothing to do.
  const hash = createHash("sha256").update(`${channelCode}\n${screenKey(clean)}`).digest("hex");
  const { error: seenErr } = await db.from("robot_snapshots").insert({ hash });
  if (seenErr) {
    if (seenErr.code === "23505") return { ok: true, result: "seen" };
    return { ok: false, error: seenErr.message };
  }
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { count } = await db.from("robot_snapshots").select("hash", { count: "exact", head: true }).gte("created_at", since);
  if ((count ?? 0) > DAILY_READS) return { ok: true, result: "limit" };

  const { data: ch } = await db.from("channels").select("id, code, name, price_multiplier, round_to, app_rewards, active").eq("code", channelCode).maybeSingle();
  if (!ch) return { ok: false, error: "unknown_channel" };
  const [{ entries, groupList }, aliasRes, settings] = await Promise.all([
    loadMenu(db),
    db.from("delivery_aliases").select("kind, source, menu_item_id, option_id").eq("channel_id", ch.id),
    db.from("cafe_settings").select("robot_auto").maybeSingle(),
  ]);

  let read: ReadOrder;
  try {
    read = await readOrderScreen(clean, entries, groupList);
  } catch (e) {
    // Forget this screen, so it is read again when the tablet sends it next time.
    await db.from("robot_snapshots").delete().eq("hash", hash);
    throw e;
  }
  const orderNo = cleanOrderNo(read.order_no);
  if (!read.is_order || !orderNo || !read.items.length) return { ok: true, result: "not_order" };

  const match = matchOrder(read, {
    channel: { id: ch.id, price_multiplier: Number(ch.price_multiplier), round_to: Number(ch.round_to), app_rewards: !!ch.app_rewards },
    menu: entries,
    groups: groupList,
    aliases: (aliasRes.data ?? []) as Alias[],
  });
  const reasons: Reason[] = [...match.reasons];
  if (settings.data?.robot_auto === false) reasons.push("auto_off");

  const { data: existing } = await db.from("delivery_orders").select("id, status, order_id, handled_by, parsed, cancelled").eq("channel_id", ch.id).eq("platform_ref", orderNo).maybeSingle();

  // Already made: only a cancellation in the app matters now.
  if (existing && existing.status !== "review") {
    if (read.status === "cancelled" && !existing.cancelled) {
      await db.from("delivery_orders").update({ cancelled: true, updated_at: new Date().toISOString() }).eq("id", existing.id);
      if (existing.status === "placed") {
        await notifyManagers(db, "delivery_cancelled", `${ch.name} #${orderNo}`);
        return { ok: true, result: "cancelled_after", id: existing.id };
      }
    }
    return { ok: true, result: "unchanged", id: existing.id };
  }
  // Waiting for a person: a later, fuller screen replaces what was read, never a shorter one.
  const prevItems = ((existing?.parsed as ReadOrder | undefined)?.items ?? []).length;
  if (existing && read.items.length < prevItems) return { ok: true, result: "unchanged", id: existing.id };

  const row = {
    channel_id: ch.id,
    platform_ref: orderNo,
    status: "review" as const,
    reasons,
    customer_name: read.customer_name?.slice(0, 80) ?? null,
    platform_total: read.items_total,
    our_total: match.ourTotal,
    parsed: read,
    lines: match.lines,
    screen_text: clean.slice(0, 8000),
    cancelled: read.status === "cancelled",
    device_id: device.id,
    updated_at: new Date().toISOString(),
  };
  let id = existing?.id as string | undefined;
  if (id) {
    await db.from("delivery_orders").update(row).eq("id", id);
  } else {
    const { data: ins, error } = await db.from("delivery_orders").insert(row).select("id").single();
    if (error) {
      // Two screens of the same new order at once: the other one made the row.
      if (error.code === "23505") return { ok: true, result: "unchanged" };
      return { ok: false, error: error.message };
    }
    id = ins.id;
  }

  if (reasons.length === 0) {
    const lines = match.lines.map((l) => ({ menu_item_id: l.menu_item_id, qty: l.qty, options: l.options, note: l.note, app_reward: l.app_reward }));
    const { error } = await db.rpc("delivery_order_place", { p_id: id, p_lines: lines, p_learn: [] });
    if (!error) return { ok: true, result: "placed", id };
    await db.from("delivery_orders").update({ reasons: ["place_failed"], parsed: { ...read, notes: [read.notes, error.message].filter(Boolean).join(" · ") } }).eq("id", id);
  }
  if (!existing) await notifyManagers(db, "delivery_review", `${ch.name} #${orderNo}`);
  return { ok: true, result: existing ? "updated" : "review", id };
}

/** Aliases a person's choices teach the robot: the app's name -> the menu item or add-on picked. */
export function learnFrom(
  lines: { source: string; menu_item_id: string | null; addons: { source: string; option_id: string | null; note?: boolean }[] }[],
) {
  const learn: { kind: "item" | "option" | "note"; source: string; menu_item_id?: string; option_id?: string }[] = [];
  for (const l of lines) {
    if (l.menu_item_id && normName(l.source)) learn.push({ kind: "item", source: normName(l.source), menu_item_id: l.menu_item_id });
    for (const a of l.addons) {
      if (!normName(a.source)) continue;
      if (a.option_id) learn.push({ kind: "option", source: normName(a.source), option_id: a.option_id });
      else if (a.note) learn.push({ kind: "note", source: normName(a.source) });
    }
  }
  return learn;
}
