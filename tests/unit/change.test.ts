import { describe, expect, it } from "vitest";
import { cashChange, parseAmount, splitPayments } from "@/lib/money";

describe("reading the cash typed on the till", () => {
  it.each([
    ["50", 50],
    ["50.5", 50.5],
    ["50,5", 50.5],
    [" 100 ", 100],
    ["٥٠", 50],
    ["٥٠٫٥", 50.5],
    ["۲۰", 20],
    [".5", 0.5],
  ])("%j is %d", (text, value) => {
    expect(parseAmount(text)).toBe(value);
  });

  it.each(["", "abc", "5-0", "1.2.3", "-5"])("%j is not an amount", (text) => {
    expect(parseAmount(text)).toBeNaN();
  });
});

describe("change", () => {
  it("gives the difference, to the fils", () => {
    expect(cashChange(21, 50)).toBe(29);
    expect(cashChange(18.5, 20)).toBe(1.5);
    expect(cashChange(0.3, 0.5)).toBe(0.2);
    expect(cashChange(36.75, 100)).toBe(63.25);
  });

  it("is zero for the exact amount, even with float noise", () => {
    expect(cashChange(0.1 + 0.2, 0.3)).toBe(0);
    expect(cashChange(21, 21)).toBe(0);
  });

  it("refuses cash that does not cover the total", () => {
    expect(cashChange(21, 20.99)).toBeNull();
    expect(cashChange(21, NaN)).toBeNull();
  });
});

describe("split payment", () => {
  it("puts the rest on card", () => {
    expect(splitPayments(46.5, 20)).toEqual([
      { method: "cash", amount: 20 },
      { method: "card", amount: 26.5 },
    ]);
  });

  it("always adds up to the total exactly", () => {
    for (const [total, cash] of [[10.1, 3.3], [99.99, 0.01], [33.35, 16.67]]) {
      const p = splitPayments(total, cash)!;
      expect(Math.round((p[0].amount + p[1].amount) * 100)).toBe(Math.round(total * 100));
    }
  });

  it("refuses a cash part of zero, or of the whole total or more", () => {
    expect(splitPayments(20, 0)).toBeNull();
    expect(splitPayments(20, 20)).toBeNull();
    expect(splitPayments(20, 25)).toBeNull();
    expect(splitPayments(20, NaN)).toBeNull();
  });
});
