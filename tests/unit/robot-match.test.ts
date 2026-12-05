import { describe, expect, it } from "vitest";
import { appItemsTotal, cleanOrderNo, matchOrder, normName, screenKey, type MenuEntry, type MenuGroup, type ReadOrder } from "@/lib/robot-match";

const talabat = { id: "ch-t", price_multiplier: 1.37, round_to: 0.5, app_rewards: false };
const beanz = { id: "ch-b", price_multiplier: 1, round_to: 0, app_rewards: true };

const menu: MenuEntry[] = [
  { id: "latte", name: "Spanish Latte", name_ar: "سبانش لاتيه", category: "White Coffee", selling_price: 21, fixed: { "ch-t": 27 }, groups: ["milk"] },
  { id: "cake", name: "Dates Cake", name_ar: "كيكة التمر", category: "Sweets", selling_price: 20, fixed: {}, groups: [] },
];
const groups: MenuGroup[] = [
  { id: "milk", options: [{ id: "oat", name: "Oat milk", name_ar: "حليب الشوفان", price_delta: 3, prices: { "ch-t": 3 } }] },
];

function order(p: Partial<ReadOrder>): ReadOrder {
  return { is_order: true, order_no: "123456", status: "new", customer_name: "Sara", items: [], items_total: null, complete: true, notes: null, ...p };
}
const item = (name: string, extra: Partial<ReadOrder["items"][number]> = {}) => ({ name, qty: 1, line_total: null, addons: [], note: null, free: false, ...extra });

describe("delivery robot matching", () => {
  it("places an exact order by itself, at the channel's prices", () => {
    const r = matchOrder(order({ items: [item("spanish latte", { qty: 2, addons: [{ name: "Oat Milk", price: 3 }] }), item("DATES CAKE")], items_total: 88 }), {
      channel: talabat, menu, groups, aliases: [],
    });
    // Latte fixed 27 + oat 3 = 30 x 2 = 60; cake 20 x 1.37 = 27.4 -> 27.50; total 87.50 (app 88, within 0.50)
    expect(r.ourTotal).toBe(87.5);
    expect(r.reasons).toEqual([]);
    expect(r.sure).toBe(true);
    expect(r.lines[0]).toMatchObject({ menu_item_id: "latte", qty: 2, options: ["oat"], sure: true });
  });

  it("matches Arabic names", () => {
    const r = matchOrder(order({ items: [item("كيكه التمر")], items_total: 20 }), { channel: beanz, menu, groups, aliases: [] });
    expect(r.lines[0].menu_item_id).toBe("cake");
    expect(r.sure).toBe(true);
  });

  it("never places a guess: an unknown name waits for a person, with Claude's guess filled in", () => {
    const r = matchOrder(order({ items: [item("Iced Spanish Latte", { menu_item_id: "latte" })], items_total: 27 }), { channel: talabat, menu, groups, aliases: [] });
    expect(r.sure).toBe(false);
    expect(r.reasons).toContain("item_unmatched");
    expect(r.lines[0]).toMatchObject({ menu_item_id: "latte", sure: false });
  });

  it("uses a name a person matched before", () => {
    const r = matchOrder(order({ items: [item("Iced Spanish Latte", { addons: [{ name: "No sugar", price: 0 }] })], items_total: 27 }), {
      channel: talabat, menu, groups,
      aliases: [
        { kind: "item", source: normName("Iced Spanish Latte"), menu_item_id: "latte", option_id: null },
        { kind: "note", source: normName("No sugar"), menu_item_id: null, option_id: null },
      ],
    });
    expect(r.sure).toBe(true);
    expect(r.lines[0].note).toBe("No sugar");
    expect(r.lines[0].options).toEqual([]);
  });

  it("an add-on it can't match waits for a person", () => {
    const r = matchOrder(order({ items: [item("Spanish Latte", { addons: [{ name: "Extra shot", price: 3 }] })], items_total: 30 }), { channel: talabat, menu, groups, aliases: [] });
    expect(r.reasons).toContain("option_unmatched");
  });

  it("a total that doesn't add up waits (a line may be missing)", () => {
    const r = matchOrder(order({ items: [item("Spanish Latte")], items_total: 54 }), { channel: talabat, menu, groups, aliases: [] });
    expect(r.reasons).toEqual(["total_differs"]);
  });

  it("a list cut off, or no total at all, waits", () => {
    const r = matchOrder(order({ items: [item("Spanish Latte")], complete: false }), { channel: talabat, menu, groups, aliases: [] });
    expect(r.reasons).toEqual(expect.arrayContaining(["not_complete", "no_total"]));
  });

  it("a Beanz reward drink is AED 0 on Beanz, and only there", () => {
    const ok = matchOrder(order({ items: [item("Spanish Latte", { free: true })], items_total: 0 }), { channel: beanz, menu, groups, aliases: [] });
    expect(ok.sure).toBe(true);
    expect(ok.lines[0].app_reward).toBe(true);
    const no = matchOrder(order({ items: [item("Spanish Latte", { free: true })], items_total: 0 }), { channel: talabat, menu, groups, aliases: [] });
    expect(no.reasons).toContain("free_not_allowed");
  });

  it("adds up the line prices when the app shows no subtotal", () => {
    expect(appItemsTotal({ items_total: null, items: [item("a", { line_total: 10 }), item("b", { line_total: 5.5 })] })).toBe(15.5);
    expect(appItemsTotal({ items_total: null, items: [item("a", { line_total: 10 }), item("b")] })).toBeNull();
  });
});

describe("screen and order numbers", () => {
  it("ignores clocks and 'minutes ago' so a redrawn screen is the same screen", () => {
    expect(screenKey("Order #123 · 2 min ago · 10:41")).toBe(screenKey("Order #123 · 3 min ago · 10:42"));
    expect(screenKey("Order #123")).not.toBe(screenKey("Order #124"));
  });
  it("cleans order numbers", () => {
    expect(cleanOrderNo("# 98 765")).toBe("98765");
    expect(cleanOrderNo("1")).toBeNull();
  });
});
