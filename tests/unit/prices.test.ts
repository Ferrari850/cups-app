import { describe, expect, it } from "vitest";
import { channelPrice, itemPrice, optionOn, optionPrice, suggestedPrice, invoiceNo, type Channel, type PosItem } from "@/lib/pos";
import { costPct } from "@/lib/costing";

// The same cases are checked against the database's channel_price() in supabase/tests/database.
// The till shows channelPrice(); the database charges channel_price(). They must agree.
export const CHANNEL_PRICE_CASES: [base: number, mult: number, step: number, expected: number][] = [
  [18, 1, 0, 18],
  [21, 1, 0, 21],
  [18, 1.37, 0.5, 25], // Talabat: 24.66 rounded up to 25.00
  [18, 1.185, 0.5, 21.5], // Falik: 21.33 rounded up to 21.50
  [10, 1.37, 0.5, 14], // 13.70 -> 14.00
  [20, 1, 0.5, 20], // already on the step: stays, no float creep to 20.50
  [12.5, 1.2, 0.5, 15], // 15.00 exactly stays 15.00
  [3, 1.1, 0.5, 3.5], // 3.30 -> 3.50 (an add-on on an app)
  [7.35, 1, 0, 7.35],
  [9.99, 1.05, 0, 10.49], // no step: rounded to fils
  [0, 1.37, 0.5, 0],
];

describe("channel prices", () => {
  it.each(CHANNEL_PRICE_CASES)("base %d x %d, step %d = %d AED", (base, mult, step, expected) => {
    expect(channelPrice(base, { price_multiplier: mult, round_to: step })).toBe(expected);
  });

  it("has no price when the menu item has none", () => {
    expect(channelPrice(null, { price_multiplier: 1.37, round_to: 0.5 })).toBeNull();
  });

  it("uses a fixed platform price before the multiplier", () => {
    const ch = { id: "talabat", price_multiplier: 1.37, round_to: 0.5 } as Channel;
    const item = { selling_price: 18, fixed: { talabat: 23 } } as unknown as PosItem;
    expect(itemPrice(item, ch)).toBe(23);
    expect(itemPrice({ ...item, fixed: {} }, ch)).toBe(25);
  });
});

describe("suggested menu price", () => {
  it("is cost / target share, plus 5% VAT, rounded up to 0.50", () => {
    // 4.20 / 30% = 14.00, + VAT = 14.70, up to 15.00
    expect(suggestedPrice(4.2, 30)).toBe(15);
    // 3 / 30% = 10, + VAT = 10.50 stays 10.50
    expect(suggestedPrice(3, 30)).toBe(10.5);
  });
  it("has no suggestion without a cost", () => {
    expect(suggestedPrice(0, 30)).toBeNull();
  });
});

describe("cost %", () => {
  it("compares cost with the price before VAT", () => {
    // 21 incl. VAT = 20 before VAT; cost 5 = 25%
    expect(costPct(5, 21)).toBeCloseTo(25, 10);
    expect(costPct(5, null)).toBeNull();
  });
});

describe("invoice numbers", () => {
  it("pads to six digits after the prefix", () => {
    expect(invoiceNo("INV-", 42)).toBe("INV-000042");
    expect(invoiceNo(null, 1234567)).toBe("1234567");
  });
});

describe("add-on prices per channel (deals)", () => {
  const talabat = { id: "tal", price_multiplier: 1.37, round_to: 0.5 };
  const walkIn = { id: "walk", price_multiplier: 1, round_to: 0 };
  const deal = { price_delta: 0, prices: { tal: 10 }, channel_only: true };
  const oat = { price_delta: 3, prices: {}, channel_only: false };

  it("uses the add-on's own channel price", () => {
    expect(optionPrice(deal, talabat)).toBe(10);
  });
  it("falls back to the channel rule", () => {
    expect(optionPrice(oat, talabat)).toBe(4.5);
    expect(optionPrice(oat, walkIn)).toBe(3);
  });
  it("hides a channel-only deal elsewhere", () => {
    expect(optionOn(deal, talabat)).toBe(true);
    expect(optionOn(deal, walkIn)).toBe(false);
    expect(optionOn(oat, walkIn)).toBe(true);
  });
});
