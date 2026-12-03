import { describe, expect, it } from "vitest";
import { checkCart, dineInChannel, missingGroups, pairings, priceOn, type TableMenu } from "@/lib/table-order";

const menu: TableMenu = {
  channelId: "walk",
  items: [
    { id: "amer", name: "Americano", name_ar: "أمريكانو", category: "Black Coffee", price: 15, image_url: null, sold_out: false, station: "bar", groups: ["beans", "extras"] },
    { id: "latte", name: "Latte", name_ar: null, category: "White", price: 18, image_url: null, sold_out: false, station: "bar", groups: ["milk"] },
    { id: "cake", name: "Dates Cake", name_ar: null, category: "Desserts", price: 22, image_url: null, sold_out: false, station: "kitchen", groups: [] },
    { id: "toast", name: "Avo Toast", name_ar: null, category: "Breakfast", price: 35, image_url: null, sold_out: false, station: "kitchen", groups: [] },
    { id: "gone", name: "Tiramisu", name_ar: null, category: "Desserts", price: 25, image_url: null, sold_out: true, station: "kitchen", groups: [] },
  ],
  groups: [
    { id: "beans", name: "Beans", name_ar: null, min_select: 1, max_select: 1, options: [{ id: "brazil", name: "Brazil", name_ar: null, price: 0 }, { id: "ethiopia", name: "Ethiopia", name_ar: null, price: 3 }] },
    { id: "extras", name: "Extras", name_ar: null, min_select: 0, max_select: 2, options: [{ id: "shot", name: "Extra shot", name_ar: null, price: 2 }, { id: "syrup", name: "Syrup", name_ar: null, price: 2 }, { id: "ice", name: "Ice", name_ar: null, price: 0 }] },
    { id: "milk", name: "Milk", name_ar: null, min_select: 0, max_select: 1, options: [{ id: "oat", name: "Oat", name_ar: null, price: 3 }] },
  ],
  popular: ["toast", "latte", "cake", "amer"],
};

describe("table order cart check", () => {
  it("prices items with their options", () => {
    const r = checkCart(
      [
        { menu_item_id: "amer", qty: 2, options: ["ethiopia", "shot"] },
        { menu_item_id: "cake", qty: 1, options: [], note: "  warm please " },
      ],
      menu,
    );
    expect(r).toEqual({
      ok: true,
      total: 2 * (15 + 3 + 2) + 22,
      lines: [
        { menu_item_id: "amer", qty: 2, options: ["ethiopia", "shot"], unit_price: 20 },
        { menu_item_id: "cake", qty: 1, options: [], note: "warm please", unit_price: 22 },
      ],
    });
  });
  it("refuses an empty cart, sold-out or unknown items and bad quantities", () => {
    expect(checkCart([], menu)).toMatchObject({ ok: false, error: "empty" });
    expect(checkCart([{ menu_item_id: "gone", qty: 1, options: [] }], menu)).toMatchObject({ ok: false, error: "unavailable", name: "Tiramisu" });
    expect(checkCart([{ menu_item_id: "nope", qty: 1, options: [] }], menu)).toMatchObject({ ok: false, error: "unavailable" });
    expect(checkCart([{ menu_item_id: "cake", qty: 0, options: [] }], menu)).toMatchObject({ ok: false, error: "quantity" });
    expect(checkCart([{ menu_item_id: "cake", qty: 21, options: [] }], menu)).toMatchObject({ ok: false, error: "quantity" });
    expect(checkCart([{ menu_item_id: "cake", qty: 1.5, options: [] }], menu)).toMatchObject({ ok: false, error: "quantity" });
  });
  it("checks the options against the item's groups and their limits", () => {
    // Required bean choice missing.
    expect(checkCart([{ menu_item_id: "amer", qty: 1, options: [] }], menu)).toMatchObject({ ok: false, error: "options" });
    // Two beans in a pick-one group.
    expect(checkCart([{ menu_item_id: "amer", qty: 1, options: ["brazil", "ethiopia"] }], menu)).toMatchObject({ ok: false, error: "options" });
    // Three extras where two are allowed.
    expect(checkCart([{ menu_item_id: "amer", qty: 1, options: ["brazil", "shot", "syrup", "ice"] }], menu)).toMatchObject({ ok: false, error: "options" });
    // Oat milk on an Americano (not its group).
    expect(checkCart([{ menu_item_id: "amer", qty: 1, options: ["brazil", "oat"] }], menu)).toMatchObject({ ok: false, error: "options" });
    // The same option twice counts once.
    expect(checkCart([{ menu_item_id: "latte", qty: 1, options: ["oat", "oat"] }], menu)).toMatchObject({ ok: true, total: 21 });
  });
  it("names the groups still missing a pick", () => {
    expect(missingGroups(menu.items[0], [], menu.groups).map((g) => g.id)).toEqual(["beans"]);
    expect(missingGroups(menu.items[0], ["brazil"], menu.groups)).toEqual([]);
  });
});

describe("goes well with", () => {
  it("suggests food with drinks and drinks with food, best sellers first", () => {
    expect(pairings([{ item: "amer" }], menu).map((i) => i.id)).toEqual(["toast", "cake"]);
    expect(pairings([{ item: "cake" }], menu).map((i) => i.id)).toEqual(["latte", "amer"]);
  });
  it("never suggests what is in the cart or sold out", () => {
    const ids = pairings([{ item: "amer" }, { item: "cake" }], menu).map((i) => i.id);
    expect(ids).toEqual(["toast", "latte"]);
    expect(ids).not.toContain("gone");
    expect(pairings([], menu)).toEqual([]);
  });
});

describe("dine-in channel and prices", () => {
  const ch = (code: string, extra = {}) => ({ code, needs_car: false, is_app: false, active: true, ...extra });
  it("uses Walk-in, else the first plain channel", () => {
    expect(dineInChannel([ch("drive_thru", { needs_car: true }), ch("walk_in")])?.code).toBe("walk_in");
    expect(dineInChannel([ch("talabat", { is_app: true }), ch("counter")])?.code).toBe("counter");
    expect(dineInChannel([ch("walk_in", { active: false })])).toBeNull();
  });
  it("prefers a fixed channel price", () => {
    expect(priceOn(15, 14, { price_multiplier: 1, round_to: 0 })).toBe(14);
    expect(priceOn(15, undefined, { price_multiplier: 1, round_to: 0 })).toBe(15);
    expect(priceOn(null, undefined, { price_multiplier: 1, round_to: 0 })).toBeNull();
  });
});
